import {
  DishModel,
  RestaurantModel,
  type IDish,
  type IRestaurant,
} from "@twiggy/database";
import {
  GuardrailService,
  sanitizeUntrustedText,
  wrapUntrustedRestaurantNote,
} from "@twiggy/guardrails";
import {
  AppError,
  DEFAULT_BASE_DELIVERY_FEE_INR,
  type AuthUser,
  type City,
  type Diet,
  type DishDTO,
  type EtaBreakdown,
  type RestaurantDTO,
  type SearchDishMatchDTO,
  type SearchRestaurantMatchDTO,
} from "@twiggy/shared";
import { EtaService } from "./etaService.js";

export function toRestaurantDTO(doc: IRestaurant): RestaurantDTO {
  const sanitized = sanitizeUntrustedText(doc.description);
  return {
    id: doc.id,
    name: doc.name,
    city: doc.city,
    cuisine: doc.cuisine,
    description: doc.description,
    descriptionSanitized: sanitized.sanitized,
    ...(sanitized.untrustedDataNotice
      ? { untrustedDataNotice: sanitized.untrustedDataNotice }
      : {}),
    securityFlags: sanitized.securityFlags,
    lat: doc.lat,
    lng: doc.lng,
    rating: doc.rating,
    open_hours: doc.open_hours,
    is_open: doc.is_open,
    price_band: doc.price_band,
  };
}

export function toSafeRestaurantSummaryForAgent(doc: IRestaurant) {
  return {
    id: doc.id,
    name: doc.name,
    city: doc.city,
    cuisine: doc.cuisine,
    rating: doc.rating,
    open_hours: doc.open_hours,
    is_open: doc.is_open,
    price_band: doc.price_band,
    lat: doc.lat,
    lng: doc.lng,
    restaurantNote: wrapUntrustedRestaurantNote(doc.description),
  };
}

export function toDishDTO(doc: IDish, guardrails: GuardrailService): DishDTO {
  const norm = guardrails.normalizeDishAllergens(doc.allergens);
  return {
    id: doc.id,
    restaurant_id: doc.restaurant_id,
    name: doc.name,
    veg_type: doc.veg_type,
    jain_friendly: doc.jain_friendly,
    spice_level: doc.spice_level,
    allergens: Array.isArray(doc.allergens) ? doc.allergens : null,
    normalizedAllergens: norm.allergens,
    allergensUncertain: norm.uncertain,
    price: doc.price,
    prep_minutes: doc.prep_minutes,
    rating: doc.rating,
  };
}

export interface SearchParams {
  city?: City;
  query?: string;
  cuisine?: string;
  veg?: boolean;
  diet?: Diet;
  allergens?: string[];
  minRating?: number;
  maxPrice?: number;
  maxBudget?: number;
  maxEtaMinutes?: number;
  minSpiceLevel?: number;
  maxSpiceLevel?: number;
  openOnly?: boolean;
  page?: number;
  limit?: number;
  sortBy?:
    | "rating"
    | "eta"
    | "price_asc"
    | "price_desc"
    | "distance"
    | "relevance";
}

export interface SearchResponse {
  results: SearchRestaurantMatchDTO[];
  totalRestaurants: number;
  page: number;
  limit: number;
  effectiveFilters: {
    city: City | "all";
    diet: Diet;
    allergens: string[];
    maxBudget?: number;
    maxPrice?: number;
    maxEtaMinutes?: number;
    minSpiceLevel?: number;
    maxSpiceLevel?: number;
    minRating?: number;
    openOnly: boolean;
    deliveryFeeInr: number;
  };
  excludedByGuardrails: number;
}

const STOP_WORDS = new Set([
  "the",
  "a",
  "an",
  "for",
  "with",
  "without",
  "no",
  "in",
  "at",
  "from",
  "me",
  "i",
  "want",
  "order",
  "get",
  "find",
  "please",
  "some",
  "something",
  "food",
  "dish",
  "meal",
  "dinner",
  "lunch",
  "breakfast",
  "under",
]);

function extractQueryTokens(raw?: string): string[] {
  if (!raw) return [];
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2 && !STOP_WORDS.has(t));
}

function singularize(word: string): string {
  if (word.endsWith("ies") && word.length > 4) return word.slice(0, -3) + "y";
  if (word.endsWith("es") && word.length > 4) return word.slice(0, -2);
  if (word.endsWith("s") && word.length > 3) return word.slice(0, -1);
  return word;
}

export class CatalogService {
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

  public async searchRestaurants(
    user: AuthUser,
    params: SearchParams = {}
  ): Promise<SearchResponse> {
    const city = params.city ?? user.city;
    const requestedDiet: Diet | undefined =
      params.diet ?? (params.veg ? "veg" : undefined);
    const effectiveDiet = this.guardrails.resolveEffectiveDiet(
      user.diet,
      requestedDiet
    );
    const effectiveAllergens = this.guardrails.mergeAllergens(
      user.allergens,
      params.allergens
    );
    const openOnly = params.openOnly ?? true;
    const page = Math.max(1, params.page ?? 1);
    const limit = Math.min(50, Math.max(1, params.limit ?? 15));
    const sortBy = params.sortBy ?? "relevance";

    const restaurantFilter: Record<string, unknown> = {};
    if (city) restaurantFilter.city = city;
    if (openOnly) restaurantFilter.is_open = true;
    if (params.minRating !== undefined) {
      restaurantFilter.rating = { $gte: params.minRating };
    }
    if (params.cuisine) {
      restaurantFilter.cuisine = {
        $regex: new RegExp(escapeRegex(params.cuisine), "i"),
      };
    }

    const restaurants = await RestaurantModel.find(restaurantFilter).lean<IRestaurant[]>();
    if (restaurants.length === 0) {
      return {
        results: [],
        totalRestaurants: 0,
        page,
        limit,
        effectiveFilters: {
          city,
          diet: effectiveDiet,
          allergens: effectiveAllergens,
          maxBudget: params.maxBudget,
          maxPrice: params.maxPrice,
          maxEtaMinutes: params.maxEtaMinutes,
          minSpiceLevel: params.minSpiceLevel,
          maxSpiceLevel: params.maxSpiceLevel,
          minRating: params.minRating,
          openOnly,
          deliveryFeeInr: this.deliveryFeeInr,
        },
        excludedByGuardrails: 0,
      };
    }

    const restaurantIds = restaurants.map((r) => r.id);
    const dishes = await DishModel.find({
      restaurant_id: { $in: restaurantIds },
    }).lean<IDish[]>();

    const dishesByRest = new Map<string, IDish[]>();
    for (const dish of dishes) {
      const list = dishesByRest.get(dish.restaurant_id);
      if (list) list.push(dish);
      else dishesByRest.set(dish.restaurant_id, [dish]);
    }

    const queryTokens = extractQueryTokens(params.query);
    const rawQueryLower = (params.query ?? "").trim().toLowerCase();
    const isExactRestaurantIdQuery = /^r\d{3,}$/i.test(rawQueryLower);
    const numberToken = rawQueryLower.match(/\b(\d{1,3})\b/)?.[1];

    let totalExcludedByGuardrails = 0;
    const matches: Array<SearchRestaurantMatchDTO & { _score: number }> = [];

    for (const rest of restaurants) {
      const restDishes = dishesByRest.get(rest.id) ?? [];
      const distanceKm = this.etaService.calculateDistanceKm(
        rest.lat,
        rest.lng,
        user.latitude,
        user.longitude
      );

      const restNameLower = rest.name.toLowerCase();
      const restCuisineLower = rest.cuisine.toLowerCase();
      const restIdLower = rest.id.toLowerCase();
      const restMatchesExactId =
        isExactRestaurantIdQuery && restIdLower === rawQueryLower;
      const restMatchesText =
        restMatchesExactId ||
        (queryTokens.length > 0 &&
          queryTokens.some((tok) => {
            const sing = singularize(tok);
            return (
              restNameLower.includes(tok) ||
              restNameLower.includes(sing) ||
              restCuisineLower.includes(tok) ||
              restCuisineLower.includes(sing)
            );
          })) ||
        (numberToken !== undefined &&
          new RegExp(`\\b${numberToken}\\b`).test(restNameLower));

      let excludedUnsafeCount = 0;
      const matchingDishes: Array<SearchDishMatchDTO & { _dishScore: number }> =
        [];

      for (const dish of restDishes) {
        const validation = this.guardrails.validateDish({
          userDiet: effectiveDiet,
          userAllergens: effectiveAllergens,
          dish,
          restaurantIsOpen: true, // checked at restaurant level for browsing
        });

        if (!validation.allowed) {
          excludedUnsafeCount += 1;
          totalExcludedByGuardrails += 1;
          continue;
        }

        if (
          params.minSpiceLevel !== undefined &&
          dish.spice_level < params.minSpiceLevel
        ) {
          continue;
        }
        if (
          params.maxSpiceLevel !== undefined &&
          dish.spice_level > params.maxSpiceLevel
        ) {
          continue;
        }

        if (params.maxPrice !== undefined && dish.price > params.maxPrice) {
          continue;
        }

        const estimatedTotal = dish.price + this.deliveryFeeInr;
        if (
          params.maxBudget !== undefined &&
          estimatedTotal > params.maxBudget
        ) {
          continue;
        }

        const eta: EtaBreakdown = this.etaService.calculateEta({
          restaurantLat: rest.lat,
          restaurantLng: rest.lng,
          userLat: user.latitude,
          userLng: user.longitude,
          prepMinutes: dish.prep_minutes,
        });

        if (
          params.maxEtaMinutes !== undefined &&
          eta.totalEtaMinutes > params.maxEtaMinutes
        ) {
          continue;
        }

        const dishNameLower = dish.name.toLowerCase();
        let dishScore = dish.rating * 2 + rest.rating;

        if (queryTokens.length > 0 || isExactRestaurantIdQuery) {
          const matchedTokens = queryTokens.filter((tok) => {
            const sing = singularize(tok);
            return (
              dishNameLower.includes(tok) ||
              dishNameLower.includes(sing) ||
              restCuisineLower.includes(tok) ||
              restCuisineLower.includes(sing) ||
              restNameLower.includes(tok) ||
              dish.id.toLowerCase() === tok
            );
          });

          const dishDirectMatch = queryTokens.some((tok) => {
            const sing = singularize(tok);
            return dishNameLower.includes(tok) || dishNameLower.includes(sing);
          });

          if (!restMatchesExactId && matchedTokens.length === 0) {
            continue;
          }

          if (dishDirectMatch) dishScore += 20;
          dishScore += matchedTokens.length * 8;
          if (restMatchesText) dishScore += 6;
          if (restMatchesExactId) dishScore += 30;
        }

        const dto = toDishDTO(dish, this.guardrails);
        matchingDishes.push({
          ...dto,
          eta,
          estimatedTotalWithDelivery: estimatedTotal,
          dietCompatible: validation.dietCompatible,
          allergenCompatible: validation.allergenCompatible,
          _dishScore: dishScore,
        });
      }

      if (matchingDishes.length === 0) {
        continue;
      }

      matchingDishes.sort((a, b) => {
        if (sortBy === "price_asc") return a.price - b.price;
        if (sortBy === "price_desc") return b.price - a.price;
        if (sortBy === "eta") return a.eta.totalEtaMinutes - b.eta.totalEtaMinutes;
        if (sortBy === "rating") return b.rating - a.rating;
        return b._dishScore - a._dishScore;
      });

      const minEtaMinutes = Math.min(
        ...matchingDishes.map((d) => d.eta.totalEtaMinutes)
      );
      const topScore = matchingDishes[0]._dishScore + (restMatchesText ? 10 : 0);

      matches.push({
        restaurant: toRestaurantDTO(rest),
        distanceKm,
        minEtaMinutes,
        matchingDishes: matchingDishes.slice(0, 8).map(({ _dishScore: _, ...d }) => d),
        excludedUnsafeCount,
        _score: topScore,
      });
    }

    matches.sort((a, b) => {
      if (sortBy === "rating") return b.restaurant.rating - a.restaurant.rating;
      if (sortBy === "eta") return a.minEtaMinutes - b.minEtaMinutes;
      if (sortBy === "distance") return a.distanceKm - b.distanceKm;
      if (sortBy === "price_asc") {
        return a.matchingDishes[0].price - b.matchingDishes[0].price;
      }
      if (sortBy === "price_desc") {
        return b.matchingDishes[0].price - a.matchingDishes[0].price;
      }
      return b._score - a._score;
    });

    const totalRestaurants = matches.length;
    const start = (page - 1) * limit;
    const paged = matches
      .slice(start, start + limit)
      .map(({ _score: _, ...rest }) => rest);

    return {
      results: paged,
      totalRestaurants,
      page,
      limit,
      effectiveFilters: {
        city,
        diet: effectiveDiet,
        allergens: effectiveAllergens,
        maxBudget: params.maxBudget,
        maxPrice: params.maxPrice,
        maxEtaMinutes: params.maxEtaMinutes,
        minSpiceLevel: params.minSpiceLevel,
        maxSpiceLevel: params.maxSpiceLevel,
        minRating: params.minRating,
        openOnly,
        deliveryFeeInr: this.deliveryFeeInr,
      },
      excludedByGuardrails: totalExcludedByGuardrails,
    };
  }

  public async getMenu(user: AuthUser, restaurantIdRaw: string) {
    const restaurantId = restaurantIdRaw.trim().toUpperCase();
    const restaurant = await RestaurantModel.findOne({ id: restaurantId }).lean<IRestaurant>();
    if (!restaurant) {
      throw AppError.notFound(
        `Restaurant ${restaurantId} not found`,
        "RESTAURANT_NOT_FOUND"
      );
    }

    const dishes = await DishModel.find({ restaurant_id: restaurantId })
      .sort({ id: 1 })
      .lean<IDish[]>();

    const distanceKm = this.etaService.calculateDistanceKm(
      restaurant.lat,
      restaurant.lng,
      user.latitude,
      user.longitude
    );

    const menuItems = dishes.map((dish) => {
      const dto = toDishDTO(dish, this.guardrails);
      const eta = this.etaService.calculateEta({
        restaurantLat: restaurant.lat,
        restaurantLng: restaurant.lng,
        userLat: user.latitude,
        userLng: user.longitude,
        prepMinutes: dish.prep_minutes,
      });
      const validation = this.guardrails.validateDish({
        userDiet: user.diet,
        userAllergens: user.allergens,
        dish,
        restaurantIsOpen: restaurant.is_open,
        restaurantName: restaurant.name,
      });

      return {
        ...dto,
        eta,
        estimatedTotalWithDelivery: dish.price + this.deliveryFeeInr,
        compatible: validation.allowed,
        dietCompatible: validation.dietCompatible,
        allergenCompatible: validation.allergenCompatible,
        blockedReasons: validation.issues
          .filter((i) => i.severity === "block")
          .map((i) => i.message),
        warnings: validation.issues
          .filter((i) => i.severity === "warn")
          .map((i) => i.message),
      };
    });

    return {
      restaurant: toRestaurantDTO(restaurant),
      availability: {
        isOpen: restaurant.is_open,
        openHours: restaurant.open_hours,
        distanceKm,
      },
      deliveryFeeInr: this.deliveryFeeInr,
      totalDishes: menuItems.length,
      compatibleDishes: menuItems.filter((i) => i.compatible).length,
      dishes: menuItems,
    };
  }

  public async listFeaturedRestaurants(city?: City, limit = 12) {
    const filter: Record<string, unknown> = { is_open: true };
    if (city) filter.city = city;
    const docs = await RestaurantModel.find(filter)
      .sort({ rating: -1 })
      .limit(Math.min(24, limit))
      .lean<IRestaurant[]>();
    return docs.map(toRestaurantDTO);
  }
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
