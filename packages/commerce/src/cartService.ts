import crypto from "node:crypto";
import {
  CartModel,
  DishModel,
  RestaurantModel,
  type ICart,
  type ICartItem,
  type IDish,
  type IRestaurant,
} from "@twiggy/database";
import { GuardrailService } from "@twiggy/guardrails";
import {
  AppError,
  DEFAULT_BASE_DELIVERY_FEE_INR,
  type AuthUser,
  type CartDTO,
  type Diet,
  type EtaBreakdown,
} from "@twiggy/shared";
import { EtaService } from "./etaService.js";

/**
 * Computes a deterministic SHA-256 hash representing the exact state bound to
 * an OrderConfirmation. Any mutation to items, quantities, prices, address,
 * user diet, or allergens invalidates prior previews.
 */
export function computeCartHash(params: {
  restaurantId: string | null;
  items: Array<{
    dishId: string;
    quantity: number;
    unitPrice: number;
  }>;
  deliveryAddress: string;
  userDiet: Diet;
  userAllergens: readonly string[];
}): string {
  const canonical = {
    restaurantId: params.restaurantId ?? "",
    items: [...params.items]
      .sort((a, b) => a.dishId.localeCompare(b.dishId))
      .map((i) => ({
        dishId: i.dishId,
        quantity: i.quantity,
        unitPrice: i.unitPrice,
      })),
    deliveryAddress: params.deliveryAddress.trim().toLowerCase(),
    userDiet: params.userDiet,
    userAllergens: [...params.userAllergens].sort(),
  };
  return crypto
    .createHash("sha256")
    .update(JSON.stringify(canonical))
    .digest("hex");
}

export class CartService {
  private readonly etaService: EtaService;
  private readonly guardrails: GuardrailService;
  private readonly deliveryFeeInr: number;

  constructor(opts: {
    etaService: EtaService;
    guardrails: GuardrailService;
    deliveryFeeInr?: number;
  }) {
    this.etaService = opts.etaService;
    this.guardrails = opts.guardrails;
    this.deliveryFeeInr = opts.deliveryFeeInr ?? DEFAULT_BASE_DELIVERY_FEE_INR;
  }

  public getDeliveryFeeInr(): number {
    return this.deliveryFeeInr;
  }

  private async buildCartDTO(user: AuthUser, cart: ICart | null): Promise<CartDTO> {
    if (!cart || cart.items.length === 0 || !cart.restaurantId) {
      return {
        userId: user.id,
        restaurantId: null,
        restaurant: null,
        items: [],
        itemCount: 0,
        subtotal: 0,
        deliveryFee: 0,
        total: 0,
        eta: null,
        validation: {
          allowed: true,
          issues: [],
          dietCompatible: true,
          allergenCompatible: true,
          allergenUncertain: false,
          budgetCompatible: true,
          restaurantOpen: true,
          requiresHighValueConfirmation: false,
        },
        updatedAt: cart?.updatedAt?.toISOString() ?? new Date().toISOString(),
      };
    }

    const restaurant = await RestaurantModel.findOne({
      id: cart.restaurantId,
    }).lean<IRestaurant>();

    const subtotal = cart.items.reduce((sum, i) => sum + i.lineTotal, 0);
    const deliveryFee = subtotal > 0 ? this.deliveryFeeInr : 0;
    const total = subtotal + deliveryFee;
    const itemCount = cart.items.reduce((sum, i) => sum + i.quantity, 0);
    const maxPrep = Math.max(...cart.items.map((i) => i.prep_minutes), 10);

    const eta: EtaBreakdown | null = restaurant
      ? this.etaService.calculateEta({
          restaurantLat: restaurant.lat,
          restaurantLng: restaurant.lng,
          userLat: user.latitude,
          userLng: user.longitude,
          prepMinutes: maxPrep,
        })
      : null;

    const validation = this.guardrails.validateCart({
      userDiet: user.diet,
      userAllergens: user.allergens,
      userBudget: user.defaultBudget,
      items: cart.items,
      total,
      restaurantIsOpen: restaurant?.is_open ?? false,
      restaurantName: restaurant?.name,
    });

    return {
      userId: user.id,
      restaurantId: cart.restaurantId,
      restaurant: restaurant
        ? {
            id: restaurant.id,
            name: restaurant.name,
            city: restaurant.city,
            cuisine: restaurant.cuisine,
            rating: restaurant.rating,
            is_open: restaurant.is_open,
            open_hours: restaurant.open_hours,
          }
        : null,
      items: cart.items.map((i) => ({
        itemId: i.itemId,
        dishId: i.dishId,
        name: i.name,
        quantity: i.quantity,
        unitPrice: i.unitPrice,
        lineTotal: i.lineTotal,
        veg_type: i.veg_type,
        jain_friendly: i.jain_friendly,
        spice_level: i.spice_level,
        allergens: [...(i.allergens ?? [])],
        allergensUncertain: Boolean(i.allergensUncertain),
        prep_minutes: i.prep_minutes,
        rating: i.rating,
      })),
      itemCount,
      subtotal,
      deliveryFee,
      total,
      eta,
      validation,
      updatedAt: cart.updatedAt?.toISOString() ?? new Date().toISOString(),
    };
  }

  public async getCart(user: AuthUser): Promise<CartDTO> {
    const cart = await CartModel.findOne({ userId: user.id }).lean<ICart>();
    return this.buildCartDTO(user, cart);
  }

  public async addItem(
    user: AuthUser,
    input: {
      dishId: string;
      quantity: number;
      replaceCart?: boolean;
      setQuantity?: boolean;
    }
  ): Promise<CartDTO> {
    const dishId = input.dishId.trim().toUpperCase();
    const dish = await DishModel.findOne({ id: dishId }).lean<IDish>();
    if (!dish) {
      throw AppError.notFound(`Dish ${dishId} not found`, "DISH_NOT_FOUND");
    }

    const restaurant = await RestaurantModel.findOne({
      id: dish.restaurant_id,
    }).lean<IRestaurant>();
    if (!restaurant) {
      throw AppError.notFound(
        `Restaurant ${dish.restaurant_id} not found`,
        "RESTAURANT_NOT_FOUND"
      );
    }

    // Handle quantity 0 with setQuantity as item removal
    if (input.setQuantity && input.quantity === 0) {
      return this.removeItem(user, dishId);
    }

    // Enforce open restaurant, diet, allergens, uncertain allergen metadata, and quantity
    const validation = this.guardrails.validateDish({
      userDiet: user.diet,
      userAllergens: user.allergens,
      dish,
      restaurantIsOpen: restaurant.is_open,
      restaurantName: restaurant.name,
      quantity: input.quantity,
    });

    if (!validation.allowed) {
      const primary = validation.issues.find((i) => i.severity === "block");
      throw AppError.unprocessable(
        primary?.code ?? "GUARDRAIL_BLOCKED",
        primary?.message ?? "This dish cannot be added to your cart.",
        {
          dishId: dish.id,
          dishName: dish.name,
          restaurantId: restaurant.id,
          issues: validation.issues,
        }
      );
    }

    let cart = await CartModel.findOne({ userId: user.id });
    if (!cart) {
      cart = new CartModel({
        userId: user.id,
        restaurantId: restaurant.id,
        items: [],
        subtotal: 0,
        deliveryFee: 0,
        total: 0,
      });
    }

    if (
      cart.restaurantId &&
      cart.restaurantId !== restaurant.id &&
      cart.items.length > 0
    ) {
      if (!input.replaceCart) {
        throw AppError.conflict(
          "CROSS_RESTAURANT_CART",
          `Your cart already contains items from restaurant ${cart.restaurantId}. Pass replaceCart: true or clear the cart before adding items from ${restaurant.name} (${restaurant.id}).`,
          {
            currentRestaurantId: cart.restaurantId,
            requestedRestaurantId: restaurant.id,
          }
        );
      }
      cart.items = [];
      cart.restaurantId = restaurant.id;
    } else {
      cart.restaurantId = restaurant.id;
    }

    const normAllergens = this.guardrails.normalizeDishAllergens(dish.allergens);
    const existingIdx = cart.items.findIndex((i) => i.dishId === dish.id);

    if (existingIdx >= 0) {
      const current = cart.items[existingIdx];
      const nextQty = input.setQuantity
        ? input.quantity
        : current.quantity + input.quantity;
      if (nextQty > 50) {
        throw AppError.badRequest(
          "INVALID_QUANTITY",
          "Maximum quantity per dish is 50."
        );
      }
      current.quantity = nextQty;
      current.unitPrice = dish.price;
      current.lineTotal = nextQty * dish.price;
      current.veg_type = dish.veg_type;
      current.jain_friendly = dish.jain_friendly;
      current.spice_level = dish.spice_level;
      current.allergens = normAllergens.allergens;
      current.allergensUncertain = normAllergens.uncertain;
      current.prep_minutes = dish.prep_minutes;
      current.rating = dish.rating;
    } else {
      const newItem: ICartItem = {
        itemId: `ci_${crypto.randomBytes(6).toString("hex")}`,
        dishId: dish.id,
        name: dish.name,
        quantity: input.quantity,
        unitPrice: dish.price,
        lineTotal: input.quantity * dish.price,
        veg_type: dish.veg_type,
        jain_friendly: dish.jain_friendly,
        spice_level: dish.spice_level,
        allergens: normAllergens.allergens,
        allergensUncertain: normAllergens.uncertain,
        prep_minutes: dish.prep_minutes,
        rating: dish.rating,
      };
      cart.items.push(newItem);
    }

    this.recalculate(cart);
    cart.markModified("items");
    await cart.save();

    return this.buildCartDTO(user, cart);
  }

  public async updateItem(
    user: AuthUser,
    itemIdOrDishId: string,
    quantity: number
  ): Promise<CartDTO> {
    if (quantity === 0) {
      return this.removeItem(user, itemIdOrDishId);
    }
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 50) {
      throw AppError.badRequest(
        "INVALID_QUANTITY",
        "Quantity must be an integer between 0 and 50."
      );
    }

    const cart = await CartModel.findOne({ userId: user.id });
    if (!cart || cart.items.length === 0) {
      throw AppError.notFound("Cart is empty", "CART_EMPTY");
    }

    const needle = itemIdOrDishId.trim();
    const idx = cart.items.findIndex(
      (i) => i.itemId === needle || i.dishId.toUpperCase() === needle.toUpperCase()
    );
    if (idx === -1) {
      throw AppError.notFound(
        `Item '${itemIdOrDishId}' not found in your cart`,
        "CART_ITEM_NOT_FOUND"
      );
    }

    const item = cart.items[idx];
    const dish = await DishModel.findOne({ id: item.dishId }).lean<IDish>();
    const restaurant = dish
      ? await RestaurantModel.findOne({ id: dish.restaurant_id }).lean<IRestaurant>()
      : null;

    if (!dish || !restaurant) {
      throw AppError.notFound("Dish or restaurant no longer exists", "DISH_NOT_FOUND");
    }

    const validation = this.guardrails.validateDish({
      userDiet: user.diet,
      userAllergens: user.allergens,
      dish,
      restaurantIsOpen: restaurant.is_open,
      restaurantName: restaurant.name,
      quantity,
    });

    if (!validation.allowed) {
      const primary = validation.issues.find((i) => i.severity === "block");
      throw AppError.unprocessable(
        primary?.code ?? "GUARDRAIL_BLOCKED",
        primary?.message ?? "Updated item violates safety constraints.",
        { issues: validation.issues }
      );
    }

    item.quantity = quantity;
    item.unitPrice = dish.price;
    item.lineTotal = dish.price * quantity;
    this.recalculate(cart);
    cart.markModified("items");
    await cart.save();

    return this.buildCartDTO(user, cart);
  }

  public async removeItem(
    user: AuthUser,
    itemIdOrDishId: string
  ): Promise<CartDTO> {
    const cart = await CartModel.findOne({ userId: user.id });
    if (!cart || cart.items.length === 0) {
      return this.buildCartDTO(user, cart);
    }

    const needle = itemIdOrDishId.trim();
    const before = cart.items.length;
    cart.items = cart.items.filter(
      (i) => i.itemId !== needle && i.dishId.toUpperCase() !== needle.toUpperCase()
    );

    if (cart.items.length === before) {
      throw AppError.notFound(
        `Item '${itemIdOrDishId}' not found in your cart`,
        "CART_ITEM_NOT_FOUND"
      );
    }

    if (cart.items.length === 0) {
      cart.restaurantId = null;
    }

    this.recalculate(cart);
    cart.markModified("items");
    await cart.save();

    return this.buildCartDTO(user, cart);
  }

  public async clearCart(user: AuthUser): Promise<CartDTO> {
    const cart = await CartModel.findOneAndUpdate(
      { userId: user.id },
      {
        $set: {
          restaurantId: null,
          items: [],
          subtotal: 0,
          deliveryFee: 0,
          total: 0,
        },
      },
      { new: true, upsert: false }
    ).lean<ICart>();

    return this.buildCartDTO(user, cart);
  }

  private recalculate(cart: ICart): void {
    const subtotal = cart.items.reduce((sum, i) => sum + i.lineTotal, 0);
    const deliveryFee = subtotal > 0 ? this.deliveryFeeInr : 0;
    cart.subtotal = subtotal;
    cart.deliveryFee = deliveryFee;
    cart.total = subtotal + deliveryFee;
  }
}
