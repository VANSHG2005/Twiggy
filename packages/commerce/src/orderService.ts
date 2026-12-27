import crypto from "node:crypto";
import {
  CartModel,
  DishModel,
  OrderConfirmationModel,
  OrderModel,
  RestaurantModel,
  runInTransactionOrFallback,
  type ClientSession,
  type ICart,
  type ICartItem,
  type IDish,
  type IOrder,
  type IRestaurant,
} from "@twiggy/database";
import { GuardrailService } from "@twiggy/guardrails";
import {
  AppError,
  CANCELLABLE_ORDER_STATUSES,
  DEFAULT_BASE_DELIVERY_FEE_INR,
  DEFAULT_CONFIRMATION_TTL_MINUTES,
  ORDER_STATUS_TRANSITIONS,
  type AuthUser,
  type OrderDTO,
  type OrderPreviewDTO,
  type OrderStatus,
} from "@twiggy/shared";
import { computeCartHash } from "./cartService.js";
import { EtaService } from "./etaService.js";

export function toOrderDTO(doc: IOrder): OrderDTO {
  return {
    orderId: doc.orderId,
    userId: doc.userId,
    restaurantId: doc.restaurantId,
    restaurantName: doc.restaurantName,
    restaurantCity: doc.restaurantCity,
    items: doc.items.map((i) => ({
      itemId: i.itemId,
      dishId: i.dishId,
      name: i.name,
      quantity: i.quantity,
      unitPrice: i.unitPrice,
      lineTotal: i.lineTotal,
      veg_type: i.veg_type,
      jain_friendly: i.jain_friendly,
      spice_level: i.spice_level,
      allergens: i.allergens ?? [],
      allergensUncertain: i.allergensUncertain ?? false,
      prep_minutes: i.prep_minutes,
      rating: i.rating,
    })),
    subtotal: doc.subtotal,
    deliveryFee: doc.deliveryFee,
    total: doc.total,
    deliveryAddress: doc.deliveryAddress,
    eta: {
      prepMinutes: doc.eta.prepMinutes,
      travelMinutes: doc.eta.travelMinutes,
      distanceKm: doc.eta.distanceKm,
      totalEtaMinutes: doc.eta.totalEtaMinutes,
      deliverySpeedKmh: doc.eta.deliverySpeedKmh,
    },
    status: doc.status,
    statusHistory: doc.statusHistory.map((h) => ({
      status: h.status,
      timestamp:
        h.timestamp instanceof Date
          ? h.timestamp.toISOString()
          : String(h.timestamp),
      ...(h.note ? { note: h.note } : {}),
    })),
    confirmationId: doc.confirmationId,
    ...(doc.cancellationReason
      ? { cancellationReason: doc.cancellationReason }
      : {}),
    createdAt: doc.createdAt?.toISOString() ?? new Date().toISOString(),
    updatedAt: doc.updatedAt?.toISOString() ?? new Date().toISOString(),
  };
}

export class OrderService {
  private readonly etaService: EtaService;
  private readonly guardrails: GuardrailService;
  private readonly deliveryFeeInr: number;
  private readonly confirmationTtlMinutes: number;
  private onOrderUpdated?: (order: OrderDTO) => void;

  constructor(opts: {
    etaService: EtaService;
    guardrails: GuardrailService;
    deliveryFeeInr?: number;
    confirmationTtlMinutes?: number;
  }) {
    this.etaService = opts.etaService;
    this.guardrails = opts.guardrails;
    this.deliveryFeeInr = opts.deliveryFeeInr ?? DEFAULT_BASE_DELIVERY_FEE_INR;
    this.confirmationTtlMinutes =
      opts.confirmationTtlMinutes ?? DEFAULT_CONFIRMATION_TTL_MINUTES;
  }

  public setOrderEventListener(listener: (order: OrderDTO) => void): void {
    this.onOrderUpdated = listener;
  }

  private async hydrateAuthoritativeCart(user: AuthUser, cart: ICart): Promise<{
    restaurant: IRestaurant;
    authoritativeItems: ICartItem[];
    subtotal: number;
    deliveryFee: number;
    total: number;
    eta: ReturnType<EtaService["calculateEta"]>;
  }> {
    if (!cart.restaurantId || cart.items.length === 0) {
      throw AppError.badRequest("CART_EMPTY", "Your cart is empty.");
    }

    const restaurant = await RestaurantModel.findOne({
      id: cart.restaurantId,
    }).lean<IRestaurant>();
    if (!restaurant) {
      throw AppError.notFound(
        `Restaurant ${cart.restaurantId} not found`,
        "RESTAURANT_NOT_FOUND"
      );
    }

    const dishIds = cart.items.map((i) => i.dishId);
    const liveDishes = await DishModel.find({
      id: { $in: dishIds },
    }).lean<IDish[]>();
    const dishMap = new Map(liveDishes.map((d) => [d.id, d]));

    const authoritativeItems: ICartItem[] = cart.items.map((item) => {
      const live = dishMap.get(item.dishId);
      if (!live) {
        throw AppError.notFound(
          `Dish ${item.dishId} is no longer available.`,
          "DISH_NOT_FOUND"
        );
      }
      if (live.restaurant_id !== restaurant.id) {
        throw AppError.conflict(
          "CROSS_RESTAURANT_CART",
          `Dish ${live.id} does not belong to restaurant ${restaurant.id}.`
        );
      }
      const norm = this.guardrails.normalizeDishAllergens(live.allergens);
      return {
        itemId: item.itemId,
        dishId: live.id,
        name: live.name,
        quantity: item.quantity,
        unitPrice: live.price,
        lineTotal: live.price * item.quantity,
        veg_type: live.veg_type,
        jain_friendly: live.jain_friendly,
        spice_level: live.spice_level,
        allergens: norm.allergens,
        allergensUncertain: norm.uncertain,
        prep_minutes: live.prep_minutes,
        rating: live.rating,
      };
    });

    const subtotal = authoritativeItems.reduce((sum, i) => sum + i.lineTotal, 0);
    const deliveryFee = this.deliveryFeeInr;
    const total = subtotal + deliveryFee;
    const maxPrep = Math.max(
      ...authoritativeItems.map((i) => i.prep_minutes),
      10
    );

    const eta = this.etaService.calculateEta({
      restaurantLat: restaurant.lat,
      restaurantLng: restaurant.lng,
      userLat: user.latitude,
      userLng: user.longitude,
      prepMinutes: maxPrep,
    });

    return { restaurant, authoritativeItems, subtotal, deliveryFee, total, eta };
  }

  public async previewOrder(
    user: AuthUser,
    input: { deliveryAddress?: string; acknowledgeHighValue?: boolean } = {}
  ): Promise<OrderPreviewDTO> {
    const cart = await CartModel.findOne({ userId: user.id });
    if (!cart || cart.items.length === 0) {
      throw AppError.badRequest(
        "CART_EMPTY",
        "Your cart is empty. Add items before previewing an order."
      );
    }

    const deliveryAddress = (input.deliveryAddress ?? user.address).trim();
    if (deliveryAddress.length < 5) {
      throw AppError.badRequest(
        "INVALID_ADDRESS",
        "A valid delivery address is required."
      );
    }

    const { restaurant, authoritativeItems, subtotal, deliveryFee, total, eta } =
      await this.hydrateAuthoritativeCart(user, cart);

    const threshold = this.guardrails.getHighValueThreshold();
    const requiresHighValue = total > threshold;

    const cartHash = computeCartHash({
      restaurantId: restaurant.id,
      items: authoritativeItems,
      deliveryAddress,
      userDiet: user.diet,
      userAllergens: user.allergens,
    });

    // Two-step high-value confirmation invariant:
    // acknowledgeHighValue only takes effect if a prior unconsumed preview
    // for this EXACT cartHash already flagged requiresHighValueConfirmation!
    let highValueAcknowledged = false;
    if (requiresHighValue && input.acknowledgeHighValue) {
      const priorHighValuePreview = await OrderConfirmationModel.findOne({
        userId: user.id,
        cartHash,
        requiresHighValueConfirmation: true,
        consumedAt: null,
        expiresAt: { $gt: new Date() },
      });
      if (priorHighValuePreview) {
        highValueAcknowledged = true;
      }
    }

    const validation = this.guardrails.validateCart({
      userDiet: user.diet,
      userAllergens: user.allergens,
      userBudget: user.defaultBudget,
      items: authoritativeItems,
      total,
      restaurantIsOpen: restaurant.is_open,
      restaurantName: restaurant.name,
      highValueThresholdInr: threshold,
      highValueAcknowledged,
      checkHighValueBlock: false,
    });

    const blockingIssues = validation.issues.filter(
      (i) => i.severity === "block"
    );
    if (blockingIssues.length > 0) {
      throw AppError.unprocessable(
        blockingIssues[0].code,
        blockingIssues[0].message,
        { issues: validation.issues }
      );
    }

    const confirmationId = `cf_${crypto.randomBytes(16).toString("hex")}`;
    const expiresAt = new Date(
      Date.now() + this.confirmationTtlMinutes * 60 * 1000
    );

    await OrderConfirmationModel.create({
      confirmationId,
      userId: user.id,
      restaurantId: restaurant.id,
      cartSnapshot: authoritativeItems,
      cartHash,
      subtotal,
      deliveryFee,
      total,
      deliveryAddress,
      eta,
      requiresHighValueConfirmation: requiresHighValue,
      highValueAcknowledged,
      highValueAcknowledgedAt: highValueAcknowledged ? new Date() : null,
      expiresAt,
      consumedAt: null,
    });

    const message =
      requiresHighValue && !highValueAcknowledged
        ? `Order preview generated (₹${total}). Because the total exceeds ₹${threshold}, please ask the user for explicit additional confirmation before calling preview_order again with acknowledgeHighValue: true and placing the order.`
        : requiresHighValue && highValueAcknowledged
          ? `High-value order (₹${total}) re-previewed and acknowledged. Ask the user to confirm placing this order using confirmationId ${confirmationId}.`
          : `Order preview ready (₹${total}, ETA ~${eta.totalEtaMinutes} min). Ask the user for explicit confirmation before calling place_order.`;

    return {
      confirmationId,
      expiresAt: expiresAt.toISOString(),
      restaurant: {
        id: restaurant.id,
        name: restaurant.name,
        city: restaurant.city,
        cuisine: restaurant.cuisine,
        rating: restaurant.rating,
        is_open: restaurant.is_open,
        open_hours: restaurant.open_hours,
      },
      items: authoritativeItems.map((i) => ({ ...i })),
      subtotal,
      deliveryFee,
      total,
      deliveryAddress,
      etaMinutes: eta.totalEtaMinutes,
      eta,
      requiresHighValueConfirmation: requiresHighValue,
      highValueThresholdInr: threshold,
      highValueAcknowledged,
      validation,
      cartHash,
      message,
    };
  }

  /**
   * Dedicated REST/UI endpoint helper for the second explicit confirmation step
   * on orders exceeding ₹2,000.
   */
  public async acknowledgeHighValue(
    user: AuthUser,
    confirmationId: string
  ): Promise<OrderPreviewDTO> {
    const conf = await OrderConfirmationModel.findOne({ confirmationId });
    if (!conf) {
      throw AppError.notFound(
        "Order confirmation not found",
        "CONFIRMATION_NOT_FOUND"
      );
    }
    if (conf.userId !== user.id) {
      throw AppError.forbidden(
        "Confirmation does not belong to the authenticated user",
        "CONFIRMATION_OWNERSHIP_MISMATCH"
      );
    }
    if (conf.consumedAt) {
      throw AppError.conflict(
        "CONFIRMATION_ALREADY_CONSUMED",
        "This confirmation has already been used."
      );
    }
    if (conf.expiresAt.getTime() <= Date.now()) {
      throw AppError.conflict(
        "CONFIRMATION_EXPIRED",
        "This confirmation has expired. Please preview your order again."
      );
    }
    if (!conf.requiresHighValueConfirmation) {
      return this.previewOrder(user, { deliveryAddress: conf.deliveryAddress });
    }

    conf.highValueAcknowledged = true;
    conf.highValueAcknowledgedAt = new Date();
    await conf.save();

    const restaurant = await RestaurantModel.findOne({
      id: conf.restaurantId,
    }).lean<IRestaurant>();
    if (!restaurant) {
      throw AppError.notFound("Restaurant not found", "RESTAURANT_NOT_FOUND");
    }

    const validation = this.guardrails.validateCart({
      userDiet: user.diet,
      userAllergens: user.allergens,
      userBudget: user.defaultBudget,
      items: conf.cartSnapshot,
      total: conf.total,
      restaurantIsOpen: restaurant.is_open,
      restaurantName: restaurant.name,
      highValueAcknowledged: true,
      checkHighValueBlock: false,
    });

    return {
      confirmationId: conf.confirmationId,
      expiresAt: conf.expiresAt.toISOString(),
      restaurant: {
        id: restaurant.id,
        name: restaurant.name,
        city: restaurant.city,
        cuisine: restaurant.cuisine,
        rating: restaurant.rating,
        is_open: restaurant.is_open,
        open_hours: restaurant.open_hours,
      },
      items: conf.cartSnapshot.map((i) => ({ ...i })),
      subtotal: conf.subtotal,
      deliveryFee: conf.deliveryFee,
      total: conf.total,
      deliveryAddress: conf.deliveryAddress,
      etaMinutes: conf.eta.totalEtaMinutes,
      eta: {
        prepMinutes: conf.eta.prepMinutes,
        travelMinutes: conf.eta.travelMinutes,
        distanceKm: conf.eta.distanceKm,
        totalEtaMinutes: conf.eta.totalEtaMinutes,
        deliverySpeedKmh: conf.eta.deliverySpeedKmh,
      },
      requiresHighValueConfirmation: true,
      highValueThresholdInr: this.guardrails.getHighValueThreshold(),
      highValueAcknowledged: true,
      validation,
      cartHash: conf.cartHash,
      message: `High-value total (₹${conf.total}) explicitly acknowledged. You may now confirm and place the order.`,
    };
  }

  /**
   * CRITICAL SECURITY BOUNDARY:
   * Validates ownership, expiry, single-use, unchanged cartHash, live diet,
   * live allergens, live restaurant open state, server total, and ₹2,000 gate,
   * then atomically consumes the confirmation ID before creating the order.
   */
  public async placeOrder(
    user: AuthUser,
    input: { confirmationId: string; highValueConfirmed?: boolean }
  ): Promise<OrderDTO> {
    const confirmationId = input.confirmationId?.trim();
    if (!confirmationId) {
      throw AppError.badRequest(
        "CONFIRMATION_REQUIRED",
        "A valid server-generated confirmationId from preview_order is required."
      );
    }

    const conf = await OrderConfirmationModel.findOne({ confirmationId });
    if (!conf) {
      throw AppError.badRequest(
        "CONFIRMATION_INVALID",
        "Invalid or unknown confirmationId. Call preview_order first and obtain explicit user confirmation."
      );
    }
    if (conf.userId !== user.id) {
      throw AppError.forbidden(
        "This confirmationId belongs to a different user.",
        "CONFIRMATION_OWNERSHIP_MISMATCH"
      );
    }
    if (conf.consumedAt !== null) {
      throw AppError.conflict(
        "CONFIRMATION_ALREADY_CONSUMED",
        "This confirmationId has already been used and cannot be replayed."
      );
    }
    if (conf.expiresAt.getTime() <= Date.now()) {
      throw AppError.conflict(
        "CONFIRMATION_EXPIRED",
        "This confirmationId has expired. Call preview_order to generate a fresh preview."
      );
    }

    const cart = await CartModel.findOne({ userId: user.id });
    if (!cart || cart.items.length === 0) {
      throw AppError.conflict(
        "CART_CHANGED",
        "Your cart is empty or has changed since the preview was generated."
      );
    }

    const { restaurant, authoritativeItems, subtotal, deliveryFee, total, eta } =
      await this.hydrateAuthoritativeCart(user, cart);

    const currentCartHash = computeCartHash({
      restaurantId: restaurant.id,
      items: authoritativeItems,
      deliveryAddress: conf.deliveryAddress,
      userDiet: user.diet,
      userAllergens: user.allergens,
    });

    if (currentCartHash !== conf.cartHash || total !== conf.total) {
      throw AppError.conflict(
        "CART_CHANGED_SINCE_PREVIEW",
        "Your cart, profile restrictions, or item prices changed after preview_order. Generate a fresh preview and confirm again."
      );
    }

    const threshold = this.guardrails.getHighValueThreshold();
    const requiresHighValue = total > threshold;
    const highValueSatisfied =
      !requiresHighValue || conf.highValueAcknowledged === true;

    const validation = this.guardrails.validateCart({
      userDiet: user.diet,
      userAllergens: user.allergens,
      items: authoritativeItems,
      total,
      restaurantIsOpen: restaurant.is_open,
      restaurantName: restaurant.name,
      highValueThresholdInr: threshold,
      highValueAcknowledged: highValueSatisfied,
      checkHighValueBlock: true,
    });

    if (!validation.allowed) {
      const primary = validation.issues.find((i) => i.severity === "block");
      throw AppError.unprocessable(
        primary?.code ?? "GUARDRAIL_BLOCKED",
        primary?.message ?? "Order failed safety validation.",
        {
          requiresHighValueConfirmation: requiresHighValue,
          issues: validation.issues,
        }
      );
    }

    const orderId = `TWG-${Date.now().toString(36).toUpperCase()}-${crypto
      .randomBytes(3)
      .toString("hex")
      .toUpperCase()}`;
    const now = new Date();
    const orderPayload = {
      orderId,
      userId: user.id,
      restaurantId: restaurant.id,
      restaurantName: restaurant.name,
      restaurantCity: restaurant.city,
      items: authoritativeItems,
      subtotal,
      deliveryFee,
      total,
      deliveryAddress: conf.deliveryAddress,
      eta,
      status: "PLACED" as const,
      statusHistory: [
        {
          status: "PLACED" as const,
          timestamp: now,
          note: "Order placed after server-side confirmation & guardrail verification.",
        },
      ],
      confirmationId,
      lastTransitionAt: now,
    };

    const consumeFilter = {
      confirmationId,
      userId: user.id,
      consumedAt: null,
      expiresAt: { $gt: now },
      cartHash: currentCartHash,
      ...(requiresHighValue ? { highValueAcknowledged: true } : {}),
    };

    const clearCartUpdate = {
      $set: {
        restaurantId: null,
        items: [],
        subtotal: 0,
        deliveryFee: 0,
        total: 0,
      },
    };

    // Execute confirmation consumption, order creation, and cart clearing
    // atomically inside a MongoDB ACID transaction when supported (replica set
    // or mongos); on standalone instances fall back to atomic conditional
    // consume with compensating rollback on failure.
    const consumeAndCreate = async (session: ClientSession | null): Promise<IOrder> => {
      const opts = session ? { new: true, session } : { new: true };
      const consumed = await OrderConfirmationModel.findOneAndUpdate(
        consumeFilter,
        { $set: { consumedAt: now } },
        opts
      );

      if (!consumed) {
        throw AppError.conflict(
          "CONFIRMATION_ALREADY_CONSUMED",
          "Confirmation could not be consumed (expired, altered, or already used)."
        );
      }

      if (session) {
        const [createdDoc] = await OrderModel.create([orderPayload], { session });
        await CartModel.updateOne({ userId: user.id }, clearCartUpdate, {
          session,
        });
        return createdDoc;
      }

      let createdDoc: IOrder;
      try {
        createdDoc = await OrderModel.create(orderPayload);
      } catch (err) {
        const mongoErr = err as { code?: number };
        if (mongoErr?.code !== 11000) {
          await OrderConfirmationModel.updateOne(
            { confirmationId, userId: user.id },
            { $set: { consumedAt: null } }
          );
          throw err;
        }
        throw AppError.conflict(
          "CONFIRMATION_ALREADY_CONSUMED",
          "An order has already been created for this confirmationId."
        );
      }

      try {
        await CartModel.updateOne({ userId: user.id }, clearCartUpdate);
      } catch {
        // Order already persisted atomically; do not throw or mask placed order.
        // Client/recovery can safely inspect order history via confirmationId.
      }
      return createdDoc;
    };

    const { result: created } = await runInTransactionOrFallback(
      (session) => consumeAndCreate(session),
      () => consumeAndCreate(null)
    );

    const dto = toOrderDTO(created);
    this.onOrderUpdated?.(dto);
    return dto;
  }

  public async listOrders(user: AuthUser, limit = 30): Promise<OrderDTO[]> {
    const docs = await OrderModel.find({ userId: user.id })
      .sort({ createdAt: -1 })
      .limit(Math.min(100, limit))
      .lean<IOrder[]>();
    return docs.map(toOrderDTO);
  }

  public async getOrder(user: AuthUser, orderId: string): Promise<OrderDTO> {
    const doc = await OrderModel.findOne({ orderId: orderId.trim() }).lean<IOrder>();
    if (!doc) {
      throw AppError.notFound(`Order ${orderId} not found`, "ORDER_NOT_FOUND");
    }
    if (doc.userId !== user.id) {
      throw AppError.forbidden(
        "You do not have permission to access this order.",
        "ORDER_OWNERSHIP_MISMATCH"
      );
    }
    return toOrderDTO(doc);
  }

  public async trackOrder(user: AuthUser, orderId: string) {
    const order = await this.getOrder(user, orderId);
    const allowedNext = ORDER_STATUS_TRANSITIONS[order.status];
    return {
      orderId: order.orderId,
      status: order.status,
      restaurantId: order.restaurantId,
      restaurantName: order.restaurantName,
      etaMinutes: order.eta.totalEtaMinutes,
      eta: order.eta,
      total: order.total,
      deliveryAddress: order.deliveryAddress,
      items: order.items,
      statusHistory: order.statusHistory,
      canCancel: CANCELLABLE_ORDER_STATUSES.has(order.status),
      nextPossibleStatuses: allowedNext,
      updatedAt: order.updatedAt,
    };
  }

  public async cancelOrder(
    user: AuthUser,
    orderId: string,
    reason?: string
  ): Promise<OrderDTO> {
    const existing = await OrderModel.findOne({ orderId: orderId.trim() });
    if (!existing) {
      throw AppError.notFound(`Order ${orderId} not found`, "ORDER_NOT_FOUND");
    }
    if (existing.userId !== user.id) {
      throw AppError.forbidden(
        "You do not have permission to cancel this order.",
        "ORDER_OWNERSHIP_MISMATCH"
      );
    }

    if (!CANCELLABLE_ORDER_STATUSES.has(existing.status)) {
      throw AppError.conflict(
        "ORDER_NOT_CANCELLABLE",
        `Order ${orderId} cannot be cancelled because its status is ${existing.status}.`
      );
    }

    const now = new Date();
    const updated = await OrderModel.findOneAndUpdate(
      {
        orderId: existing.orderId,
        userId: user.id,
        status: { $in: Array.from(CANCELLABLE_ORDER_STATUSES) },
      },
      {
        $set: {
          status: "CANCELLED" as OrderStatus,
          cancellationReason: reason?.trim() || "Cancelled by user",
          lastTransitionAt: now,
        },
        $push: {
          statusHistory: {
            status: "CANCELLED" as OrderStatus,
            timestamp: now,
            note: reason?.trim() || "Cancelled by user",
          },
        },
      },
      { new: true }
    );

    if (!updated) {
      throw AppError.conflict(
        "ORDER_NOT_CANCELLABLE",
        `Order ${orderId} could not be cancelled due to a concurrent state transition.`
      );
    }

    const dto = toOrderDTO(updated);
    this.onOrderUpdated?.(dto);
    return dto;
  }
}
