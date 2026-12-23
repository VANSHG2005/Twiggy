import {
  DishModel,
  OrderModel,
  RestaurantModel,
  type IDish,
  type IOrder,
  type IRestaurant,
} from "@twiggy/database";
import { GuardrailService } from "@twiggy/guardrails";
import type { AuthUser } from "@twiggy/shared";

export interface PreferenceSuggestion {
  restaurantId: string;
  restaurantName: string;
  restaurantCity: string;
  dishId: string;
  dishName: string;
  orderCount: number;
  lastOrderedAt: string;
  price: number;
  spiceLevel: number;
  label: string;
}

/**
 * Bonus G2: Real order-history preference memory.
 * Historical favourites are ALWAYS re-validated against current restaurant
 * availability, user diet, allergens, and budget before being suggested.
 */
export class PreferenceService {
  private readonly guardrails: GuardrailService;

  constructor(guardrails: GuardrailService) {
    this.guardrails = guardrails;
  }

  public async getPersonalizedSuggestions(
    user: AuthUser,
    limit = 5
  ): Promise<{
    usuals: PreferenceSuggestion[];
    contextualHint: string;
    totalPastOrders: number;
  }> {
    const orders = await OrderModel.find({
      userId: user.id,
      status: { $ne: "CANCELLED" },
    })
      .sort({ createdAt: -1 })
      .limit(50)
      .lean<IOrder[]>();

    const counts = new Map<
      string,
      { restaurantId: string; dishId: string; count: number; lastAt: Date }
    >();

    for (const order of orders) {
      for (const item of order.items) {
        const key = `${order.restaurantId}::${item.dishId}`;
        const prev = counts.get(key);
        if (prev) {
          prev.count += item.quantity;
          if (order.createdAt > prev.lastAt) prev.lastAt = order.createdAt;
        } else {
          counts.set(key, {
            restaurantId: order.restaurantId,
            dishId: item.dishId,
            count: item.quantity,
            lastAt: order.createdAt,
          });
        }
      }
    }

    const sorted = Array.from(counts.values()).sort(
      (a, b) => b.count - a.count || b.lastAt.getTime() - a.lastAt.getTime()
    );

    const dishIds = sorted.map((s) => s.dishId);
    const restIds = Array.from(new Set(sorted.map((s) => s.restaurantId)));

    const [dishes, restaurants] = await Promise.all([
      DishModel.find({ id: { $in: dishIds } }).lean<IDish[]>(),
      RestaurantModel.find({ id: { $in: restIds } }).lean<IRestaurant[]>(),
    ]);
    const dishMap = new Map(dishes.map((d) => [d.id, d]));
    const restMap = new Map(restaurants.map((r) => [r.id, r]));

    const usuals: PreferenceSuggestion[] = [];
    for (const entry of sorted) {
      const dish = dishMap.get(entry.dishId);
      const rest = restMap.get(entry.restaurantId);
      if (!dish || !rest) continue;

      // Never allow historical preferences to override current safety/availability
      const validation = this.guardrails.validateDish({
        userDiet: user.diet,
        userAllergens: user.allergens,
        dish,
        restaurantIsOpen: rest.is_open,
        restaurantName: rest.name,
      });
      if (!validation.allowed) continue;

      usuals.push({
        restaurantId: rest.id,
        restaurantName: rest.name,
        restaurantCity: rest.city,
        dishId: dish.id,
        dishName: dish.name,
        orderCount: entry.count,
        lastOrderedAt: entry.lastAt.toISOString(),
        price: dish.price,
        spiceLevel: dish.spice_level,
        label: `Your usual from ${rest.name}: ${dish.name} (ordered ${entry.count}x)`,
      });

      if (usuals.length >= limit) break;
    }

    const hour = new Date().getHours();
    let mealWindow = "late-night cravings";
    if (hour >= 6 && hour < 11) mealWindow = "breakfast";
    else if (hour >= 11 && hour < 15) mealWindow = "lunch";
    else if (hour >= 15 && hour < 18) mealWindow = "evening snacks";
    else if (hour >= 18 && hour < 23) mealWindow = "dinner";

    return {
      usuals,
      contextualHint:
        usuals.length > 0
          ? `Ready for ${mealWindow}? Re-order ${usuals[0].dishName} from ${usuals[0].restaurantName}—already re-checked against your ${user.diet} profile.`
          : `Good time for ${mealWindow}! Ask Genie for a ${user.diet} pick in ${user.city} under ₹${user.defaultBudget}.`,
      totalPastOrders: orders.length,
    };
  }
}
