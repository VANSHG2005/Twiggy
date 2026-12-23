import crypto from "node:crypto";
import {
  DishModel,
  GroupOrderModel,
  OrderModel,
  RestaurantModel,
  type IDish,
  type IGroupOrder,
  type IRestaurant,
} from "@twiggy/database";
import { GuardrailService } from "@twiggy/guardrails";
import {
  AppError,
  DEFAULT_BASE_DELIVERY_FEE_INR,
  type AuthUser,
  type OrderDTO,
} from "@twiggy/shared";
import { EtaService } from "./etaService.js";
import { toOrderDTO } from "./orderService.js";

/**
 * Bonus Group Orders service backed by MongoDB.
 * Each contributor's item is validated against that contributor's diet/allergens
 * and restaurant open status. Only the organizer can confirm & place the order.
 */
export class GroupOrderService {
  private readonly guardrails: GuardrailService;
  private readonly etaService: EtaService;
  private readonly deliveryFeeInr: number;

  constructor(opts: {
    guardrails: GuardrailService;
    etaService: EtaService;
    deliveryFeeInr?: number;
  }) {
    this.guardrails = opts.guardrails;
    this.etaService = opts.etaService;
    this.deliveryFeeInr = opts.deliveryFeeInr ?? DEFAULT_BASE_DELIVERY_FEE_INR;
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

  public async placeGroupOrder(
    organizer: AuthUser,
    codeOrId: string,
    highValueConfirmed: boolean
  ): Promise<OrderDTO> {
    const needle = codeOrId.trim().toUpperCase();
    const group = await GroupOrderModel.findOne({
      $or: [{ inviteCode: needle }, { groupId: needle }],
    });
    if (!group) {
      throw AppError.notFound("Group order not found", "GROUP_NOT_FOUND");
    }
    if (group.organizerId !== organizer.id) {
      throw AppError.forbidden(
        "Only the group organizer can place this group order.",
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
    if (!restaurant || !restaurant.is_open) {
      throw AppError.unprocessable(
        "RESTAURANT_CLOSED",
        "Restaurant is closed and cannot accept this group order."
      );
    }

    const threshold = this.guardrails.getHighValueThreshold();
    if (group.total > threshold && !highValueConfirmed) {
      throw AppError.unprocessable(
        "HIGH_VALUE_CONFIRMATION_REQUIRED",
        `Group total (₹${group.total}) exceeds ₹${threshold}. Explicit confirmation is required.`
      );
    }

    const orderId = `TWG-G-${Date.now().toString(36).toUpperCase()}-${crypto
      .randomBytes(2)
      .toString("hex")
      .toUpperCase()}`;
    const eta = this.etaService.calculateEta({
      restaurantLat: restaurant.lat,
      restaurantLng: restaurant.lng,
      userLat: organizer.latitude,
      userLng: organizer.longitude,
      prepMinutes: 25,
    });
    const now = new Date();

    const order = await OrderModel.create({
      orderId,
      userId: organizer.id,
      restaurantId: restaurant.id,
      restaurantName: restaurant.name,
      restaurantCity: restaurant.city,
      items: group.items.map((i) => ({
        itemId: i.itemId,
        dishId: i.dishId,
        name: `${i.name} (${i.contributorName})`,
        quantity: i.quantity,
        unitPrice: i.unitPrice,
        lineTotal: i.lineTotal,
        veg_type: i.veg_type,
        jain_friendly: false,
        spice_level: 1,
        allergens: i.allergens,
        allergensUncertain: false,
        prep_minutes: 20,
        rating: 4.5,
      })),
      subtotal: group.subtotal,
      deliveryFee: group.deliveryFee,
      total: group.total,
      deliveryAddress: group.deliveryAddress,
      eta,
      status: "PLACED",
      statusHistory: [
        {
          status: "PLACED",
          timestamp: now,
          note: `Group order '${group.title}' confirmed by organizer.`,
        },
      ],
      confirmationId: `grp_cf_${group.groupId}_${crypto.randomBytes(4).toString("hex")}`,
      lastTransitionAt: now,
    });

    group.status = "PLACED";
    group.placedOrderId = orderId;
    await group.save();

    return toOrderDTO(order);
  }
}
