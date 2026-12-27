import crypto from "node:crypto";
import {
  DishModel,
  GroupOrderModel,
  OrderConfirmationModel,
  OrderModel,
  RestaurantModel,
  UserModel,
  runInTransactionOrFallback,
  type ClientSession,
  type ICartItem,
  type IDish,
  type IGroupOrder,
  type IOrder,
  type IRestaurant,
  type IUser,
} from "@twiggy/database";
import { GuardrailService } from "@twiggy/guardrails";
import {
  AppError,
  DEFAULT_BASE_DELIVERY_FEE_INR,
  DEFAULT_CONFIRMATION_TTL_MINUTES,
  type AuthUser,
  type OrderDTO,
  type OrderPreviewDTO,
} from "@twiggy/shared";
import { computeCartHash } from "./cartService.js";
import { EtaService } from "./etaService.js";
import { toOrderDTO } from "./orderService.js";

/**
 * Group Orders service backed by MongoDB.
 * Uses the exact same server-issued, expiring, single-use OrderConfirmation
 * lifecycle as individual checkout—no synthetic confirmation IDs.
 * Every contributor's dish is re-validated against live restaurant/dish data
 * and that contributor's current diet & allergen profile at preview and placement.
 */
export class GroupOrderService {
  private readonly guardrails: GuardrailService;
  private readonly etaService: EtaService;
  private readonly deliveryFeeInr: number;
  private readonly confirmationTtlMinutes: number;

  constructor(opts: {
    guardrails: GuardrailService;
    etaService: EtaService;
    deliveryFeeInr?: number;
    confirmationTtlMinutes?: number;
  }) {
    this.guardrails = opts.guardrails;
    this.etaService = opts.etaService;
    this.deliveryFeeInr = opts.deliveryFeeInr ?? DEFAULT_BASE_DELIVERY_FEE_INR;
    this.confirmationTtlMinutes =
      opts.confirmationTtlMinutes ?? DEFAULT_CONFIRMATION_TTL_MINUTES;
  }

  public async createGroup(
    organizer: AuthUser,
    input: { title: string; restaurantId: string; deliveryAddress?: string }
  ): Promise<IGroupOrder> {
    const restId = input.restaurantId.trim().toUpperCase();
    const restaurant = await RestaurantModel.findOne({ id: restId }).lean<IRestaurant>();
    if (!restaurant) {
      throw AppError.notFound(`Restaurant ${restId} not found`, "RESTAURANT_NOT_FOUND");
    }
    if (!restaurant.is_open) {
      throw AppError.unprocessable(
        "RESTAURANT_CLOSED",
        `${restaurant.name} is currently closed and cannot accept group orders.`
      );
    }

    const groupId = `GRP-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;
    const inviteCode = crypto.randomBytes(3).toString("hex").toUpperCase();

    return GroupOrderModel.create({
      groupId,
      inviteCode,
      title: input.title,
      organizerId: organizer.id,
      organizerName: organizer.name,
      restaurantId: restaurant.id,
      restaurantName: restaurant.name,
      restaurantCity: restaurant.city,
      deliveryAddress: input.deliveryAddress ?? organizer.address,
      participants: [{ userId: organizer.id, name: organizer.name }],
      items: [],
      subtotal: 0,
      deliveryFee: 0,
      total: 0,
      status: "OPEN",
    });
  }

  public async listMyGroups(user: AuthUser) {
    return GroupOrderModel.find({
      $or: [{ organizerId: user.id }, { "participants.userId": user.id }],
    })
      .sort({ updatedAt: -1 })
      .limit(25)
      .lean();
  }

  public async getGroupByCodeOrId(codeOrId: string) {
    const needle = codeOrId.trim().toUpperCase();
    const group = await GroupOrderModel.findOne({
      $or: [{ inviteCode: needle }, { groupId: needle }],
    }).lean();
    if (!group) {
      throw AppError.notFound("Group order not found", "GROUP_NOT_FOUND");
    }
    return group;
  }

  public async addItem(
    contributor: AuthUser,
    codeOrId: string,
    input: { dishId: string; quantity: number }
  ) {
    const needle = codeOrId.trim().toUpperCase();
    const group = await GroupOrderModel.findOne({
      $or: [{ inviteCode: needle }, { groupId: needle }],
    });
    if (!group) {
      throw AppError.notFound("Group order not found", "GROUP_NOT_FOUND");
    }
    if (group.status !== "OPEN") {
      throw AppError.conflict("GROUP_CLOSED", "This group order is no longer open.");
    }

    const dish = await DishModel.findOne({
      id: input.dishId.trim().toUpperCase(),
    }).lean<IDish>();
    if (!dish || dish.restaurant_id !== group.restaurantId) {
      throw AppError.badRequest(
        "INVALID_GROUP_DISH",
        `Dish must belong to ${group.restaurantName} (${group.restaurantId}).`
      );
    }

    const restaurant = await RestaurantModel.findOne({
      id: group.restaurantId,
    }).lean<IRestaurant>();
    if (!restaurant) {
      throw AppError.notFound("Restaurant not found", "RESTAURANT_NOT_FOUND");
    }

    const validation = this.guardrails.validateDish({
      userDiet: contributor.diet,
      userAllergens: contributor.allergens,
      dish,
      restaurantIsOpen: restaurant.is_open,
      restaurantName: restaurant.name,
      quantity: input.quantity,
    });
    if (!validation.allowed) {
      const primary = validation.issues.find((i) => i.severity === "block");
      throw AppError.unprocessable(
        primary?.code ?? "GUARDRAIL_BLOCKED",
        primary?.message ?? "Item violates your dietary or allergen safety rules."
      );
    }

    if (!group.participants.some((p) => p.userId === contributor.id)) {
      group.participants.push({ userId: contributor.id, name: contributor.name });
    }

    const norm = this.guardrails.normalizeDishAllergens(dish.allergens);
    group.items.push({
      itemId: `gi_${crypto.randomBytes(5).toString("hex")}`,
      contributorId: contributor.id,
      contributorName: contributor.name,
      dishId: dish.id,
      name: dish.name,
      quantity: input.quantity,
      unitPrice: dish.price,
      lineTotal: dish.price * input.quantity,
      veg_type: dish.veg_type,
      allergens: norm.allergens,
    });

    group.subtotal = group.items.reduce((sum, i) => sum + i.lineTotal, 0);
    group.deliveryFee = group.subtotal > 0 ? this.deliveryFeeInr : 0;
    group.total = group.subtotal + group.deliveryFee;
    group.markModified("items");
    group.markModified("participants");
    await group.save();
    return group;
  }

  private async hydrateAndValidateGroup(organizer: AuthUser, group: IGroupOrder) {
    if (group.organizerId !== organizer.id) {
      throw AppError.forbidden(
        "Only the group organizer can preview or place this group order.",
        "NOT_ORGANIZER"
      );
    }
    if (group.status !== "OPEN" || group.items.length === 0) {
      throw AppError.conflict(
        "GROUP_NOT_PLACEABLE",
        "Group order must be OPEN and contain at least one item."
      );
    }

    const restaurant = await RestaurantModel.findOne({
      id: group.restaurantId,
    }).lean<IRestaurant>();
    if (!restaurant) {
      throw AppError.notFound("Restaurant not found", "RESTAURANT_NOT_FOUND");
    }
    if (!restaurant.is_open) {
      throw AppError.unprocessable(
        "RESTAURANT_CLOSED",
        `${restaurant.name} is currently closed and cannot accept this group order.`
      );
    }

    const dishIds = Array.from(new Set(group.items.map((i) => i.dishId)));
    const contributorIds = Array.from(
      new Set(group.items.map((i) => i.contributorId))
    );

    const [liveDishes, contributors] = await Promise.all([
      DishModel.find({ id: { $in: dishIds } }).lean<IDish[]>(),
      UserModel.find({ _id: { $in: contributorIds } }).lean<IUser[]>(),
    ]);
    const dishMap = new Map(liveDishes.map((d) => [d.id, d]));
    const userMap = new Map(contributors.map((u) => [u._id.toString(), u]));

    const authoritativeItems: ICartItem[] = [];
    for (const item of group.items) {
      const liveDish = dishMap.get(item.dishId);
      if (!liveDish || liveDish.restaurant_id !== restaurant.id) {
        throw AppError.notFound(
          `Dish ${item.dishId} is no longer available from ${restaurant.id}.`,
          "DISH_NOT_FOUND"
        );
      }

      const contributor = userMap.get(item.contributorId);
      const diet = contributor?.diet ?? organizer.diet;
      const allergens = contributor?.allergens ?? organizer.allergens;
      const check = this.guardrails.validateDish({
        userDiet: diet,
        userAllergens: allergens,
        dish: liveDish,
        restaurantIsOpen: restaurant.is_open,
        restaurantName: restaurant.name,
        quantity: item.quantity,
      });
      if (!check.allowed) {
        const primary = check.issues.find((i) => i.severity === "block");
        throw AppError.unprocessable(
          primary?.code ?? "GUARDRAIL_BLOCKED",
          `Item '${liveDish.name}' for ${item.contributorName} failed safety checks: ${primary?.message ?? "blocked"}`
        );
      }

      const norm = this.guardrails.normalizeDishAllergens(liveDish.allergens);
      authoritativeItems.push({
        itemId: item.itemId,
        dishId: liveDish.id,
        name: `${liveDish.name} (${item.contributorName})`,
        quantity: item.quantity,
        unitPrice: liveDish.price,
        lineTotal: liveDish.price * item.quantity,
        veg_type: liveDish.veg_type,
        jain_friendly: liveDish.jain_friendly,
        spice_level: liveDish.spice_level,
        allergens: norm.allergens,
        allergensUncertain: norm.uncertain,
        prep_minutes: liveDish.prep_minutes,
        rating: liveDish.rating,
      });
    }

    const subtotal = authoritativeItems.reduce((sum, i) => sum + i.lineTotal, 0);
    const deliveryFee = subtotal > 0 ? this.deliveryFeeInr : 0;
    const total = subtotal + deliveryFee;
    const maxPrep = Math.max(
      ...authoritativeItems.map((i) => i.prep_minutes),
      15
    );
    const eta = this.etaService.calculateEta({
      restaurantLat: restaurant.lat,
      restaurantLng: restaurant.lng,
      userLat: organizer.latitude,
      userLng: organizer.longitude,
      prepMinutes: maxPrep,
    });

    const cartHash = computeCartHash({
      restaurantId: `group:${group.groupId}:${restaurant.id}`,
      items: authoritativeItems,
      deliveryAddress: group.deliveryAddress,
      userDiet: organizer.diet,
      userAllergens: organizer.allergens,
    });

    return {
      restaurant,
      authoritativeItems,
      subtotal,
      deliveryFee,
      total,
      eta,
      cartHash,
    };
  }

  public async previewGroupOrder(
    organizer: AuthUser,
    codeOrId: string,
    opts: { acknowledgeHighValue?: boolean } = {}
  ): Promise<OrderPreviewDTO> {
    const needle = codeOrId.trim().toUpperCase();
    const group = await GroupOrderModel.findOne({
      $or: [{ inviteCode: needle }, { groupId: needle }],
    });
    if (!group) {
      throw AppError.notFound("Group order not found", "GROUP_NOT_FOUND");
    }

    const { restaurant, authoritativeItems, subtotal, deliveryFee, total, eta, cartHash } =
      await this.hydrateAndValidateGroup(organizer, group);

    const threshold = this.guardrails.getHighValueThreshold();
    const requiresHighValue = total > threshold;

    let highValueAcknowledged = false;
    if (requiresHighValue && opts.acknowledgeHighValue) {
      const prior = await OrderConfirmationModel.findOne({
        userId: organizer.id,
        cartHash,
        requiresHighValueConfirmation: true,
        consumedAt: null,
        expiresAt: { $gt: new Date() },
      });
      if (prior) highValueAcknowledged = true;
    }

    const confirmationId = `cf_${crypto.randomBytes(16).toString("hex")}`;
    const expiresAt = new Date(
      Date.now() + this.confirmationTtlMinutes * 60 * 1000
    );

    await OrderConfirmationModel.create({
      confirmationId,
      userId: organizer.id,
      restaurantId: restaurant.id,
      cartSnapshot: authoritativeItems,
      cartHash,
      subtotal,
      deliveryFee,
      total,
      deliveryAddress: group.deliveryAddress,
      eta,
      requiresHighValueConfirmation: requiresHighValue,
      highValueAcknowledged,
      highValueAcknowledgedAt: highValueAcknowledged ? new Date() : null,
      expiresAt,
      consumedAt: null,
    });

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
      items: authoritativeItems,
      subtotal,
      deliveryFee,
      total,
      deliveryAddress: group.deliveryAddress,
      etaMinutes: eta.totalEtaMinutes,
      eta,
      requiresHighValueConfirmation: requiresHighValue,
      highValueThresholdInr: threshold,
      highValueAcknowledged,
      validation: {
        allowed: true,
        issues: requiresHighValue && !highValueAcknowledged
          ? [
              {
                code: "HIGH_VALUE_CONFIRMATION_REQUIRED",
                severity: "warn",
                message: `Group total (₹${total}) exceeds ₹${threshold}. Explicit additional confirmation is required.`,
              },
            ]
          : [],
        dietCompatible: true,
        allergenCompatible: true,
        allergenUncertain: false,
        budgetCompatible: true,
        restaurantOpen: restaurant.is_open,
        requiresHighValueConfirmation: requiresHighValue,
      },
      cartHash,
      message:
        requiresHighValue && !highValueAcknowledged
          ? `Group order preview ready (₹${total}). Acknowledge the total above ₹${threshold} before placing.`
          : `Group order preview ready (₹${total}). Confirm to place using confirmationId ${confirmationId}.`,
    };
  }

  public async placeGroupOrder(
    organizer: AuthUser,
    codeOrId: string,
    confirmationId: string
  ): Promise<OrderDTO> {
    const trimmedConf = confirmationId?.trim();
    if (!trimmedConf) {
      throw AppError.badRequest(
        "CONFIRMATION_REQUIRED",
        "A server-generated confirmationId from group order preview is required."
      );
    }

    const conf = await OrderConfirmationModel.findOne({
      confirmationId: trimmedConf,
    });
    if (!conf) {
      throw AppError.badRequest(
        "CONFIRMATION_INVALID",
        "Invalid or unknown confirmationId. Preview the group order first."
      );
    }
    if (conf.userId !== organizer.id) {
      throw AppError.forbidden(
        "This confirmationId belongs to a different user.",
        "CONFIRMATION_OWNERSHIP_MISMATCH"
      );
    }
    if (conf.consumedAt !== null) {
      throw AppError.conflict(
        "CONFIRMATION_ALREADY_CONSUMED",
        "This confirmationId has already been used."
      );
    }
    if (conf.expiresAt.getTime() <= Date.now()) {
      throw AppError.conflict(
        "CONFIRMATION_EXPIRED",
        "This confirmationId has expired. Preview the group order again."
      );
    }

    const needle = codeOrId.trim().toUpperCase();
    const group = await GroupOrderModel.findOne({
      $or: [{ inviteCode: needle }, { groupId: needle }],
    });
    if (!group) {
      throw AppError.notFound("Group order not found", "GROUP_NOT_FOUND");
    }

    const { restaurant, authoritativeItems, subtotal, deliveryFee, total, eta, cartHash } =
      await this.hydrateAndValidateGroup(organizer, group);

    if (cartHash !== conf.cartHash || total !== conf.total) {
      throw AppError.conflict(
        "CART_CHANGED_SINCE_PREVIEW",
        "The group cart or contributor safety rules changed since preview. Generate a fresh preview."
      );
    }

    const threshold = this.guardrails.getHighValueThreshold();
    const requiresHighValue = total > threshold;
    if (requiresHighValue && !conf.highValueAcknowledged) {
      throw AppError.unprocessable(
        "HIGH_VALUE_CONFIRMATION_REQUIRED",
        `Group total (₹${total}) exceeds ₹${threshold}. Explicit additional confirmation is required before placement.`
      );
    }

    const now = new Date();
    const orderId = `TWG-G-${Date.now().toString(36).toUpperCase()}-${crypto
      .randomBytes(2)
      .toString("hex")
      .toUpperCase()}`;

    const orderPayload = {
      orderId,
      userId: organizer.id,
      restaurantId: restaurant.id,
      restaurantName: restaurant.name,
      restaurantCity: restaurant.city,
      items: authoritativeItems,
      subtotal,
      deliveryFee,
      total,
      deliveryAddress: group.deliveryAddress,
      eta,
      status: "PLACED" as const,
      statusHistory: [
        {
          status: "PLACED" as const,
          timestamp: now,
          note: `Group order '${group.title}' confirmed by organizer.`,
        },
      ],
      confirmationId: trimmedConf,
      lastTransitionAt: now,
    };

    const consumeAndPlace = async (session: ClientSession | null): Promise<IOrder> => {
      const opts = session ? { new: true, session } : { new: true };
      const consumed = await OrderConfirmationModel.findOneAndUpdate(
        {
          confirmationId: trimmedConf,
          userId: organizer.id,
          consumedAt: null,
          expiresAt: { $gt: now },
          cartHash,
          ...(requiresHighValue ? { highValueAcknowledged: true } : {}),
        },
        { $set: { consumedAt: now } },
        opts
      );
      if (!consumed) {
        throw AppError.conflict(
          "CONFIRMATION_ALREADY_CONSUMED",
          "Confirmation could not be consumed (expired, altered, or already used)."
        );
      }

      const lockedGroup = await GroupOrderModel.findOneAndUpdate(
        { groupId: group.groupId, status: "OPEN" },
        { $set: { status: "PLACED", placedOrderId: orderId } },
        opts
      );
      if (!lockedGroup) {
        if (!session) {
          await OrderConfirmationModel.updateOne(
            { confirmationId: trimmedConf, userId: organizer.id },
            { $set: { consumedAt: null } }
          );
        }
        throw AppError.conflict(
          "GROUP_NOT_PLACEABLE",
          "Group order is no longer OPEN."
        );
      }

      if (session) {
        const [created] = await OrderModel.create([orderPayload], { session });
        return created;
      }

      try {
        return await OrderModel.create(orderPayload);
      } catch (err) {
        await OrderConfirmationModel.updateOne(
          { confirmationId: trimmedConf, userId: organizer.id },
          { $set: { consumedAt: null } }
        );
        await GroupOrderModel.updateOne(
          { groupId: group.groupId, placedOrderId: orderId },
          { $set: { status: "OPEN", placedOrderId: undefined } }
        );
        throw err;
      }
    };

    const { result: order } = await runInTransactionOrFallback(
      (session) => consumeAndPlace(session),
      () => consumeAndPlace(null)
    );

    return toOrderDTO(order);
  }
}
