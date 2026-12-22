import {
  DEFAULT_HIGH_VALUE_THRESHOLD_INR,
  type Diet,
  type GuardrailIssue,
  type GuardrailValidationResult,
  type VegType,
} from "@twiggy/shared";
import {
  checkAllergenConflicts,
  mergeAllergens,
  normalizeDishAllergens,
  normalizeUserAllergens,
} from "./allergens.js";

/**
 * Strictness ranking for diet enforcement.
 * A request can make the diet MORE restrictive, never LESS restrictive
 * than the authenticated user's profile diet.
 */
const DIET_COMPATIBILITY: Record<Diet, ReadonlySet<VegType>> = {
  nonveg: new Set(["veg", "egg", "nonveg"]),
  eggetarian: new Set(["veg", "egg"]),
  veg: new Set(["veg"]),
  jain: new Set(["veg"]), // Plus mandatory jain_friendly === true check
};

export interface DishGuardrailSubject {
  id: string;
  name: string;
  veg_type: VegType;
  jain_friendly: boolean;
  allergens: unknown;
  price?: number;
}

export function isDishDietCompatible(
  diet: Diet,
  dish: Pick<DishGuardrailSubject, "veg_type" | "jain_friendly">
): boolean {
  if (!DIET_COMPATIBILITY[diet].has(dish.veg_type)) {
    return false;
  }
  if (diet === "jain") {
    return dish.jain_friendly === true && dish.veg_type === "veg";
  }
  return true;
}

/**
 * Resolves the effective diet from profile diet + optional request filter.
 * Ensures a caller cannot weaken a user's dietary restriction (e.g. a veg user
 * cannot request nonveg, and a jain user cannot relax to plain veg).
 */
export function resolveEffectiveDiet(
  profileDiet: Diet,
  requestedDiet?: Diet
): Diet {
  if (!requestedDiet) return profileDiet;
  if (profileDiet === "jain") return "jain";
  if (profileDiet === "veg") {
    return requestedDiet === "jain" ? "jain" : "veg";
  }
  if (profileDiet === "eggetarian") {
    if (requestedDiet === "jain" || requestedDiet === "veg") {
      return requestedDiet;
    }
    return "eggetarian";
  }
  return requestedDiet;
}

export interface ValidateDishInput {
  userDiet: Diet;
  userAllergens: readonly string[];
  dish: DishGuardrailSubject;
  restaurantIsOpen: boolean;
  restaurantName?: string;
  quantity?: number;
}

export interface ValidateCartInput {
  userDiet: Diet;
  userAllergens: readonly string[];
  userBudget?: number;
  enforceBudget?: boolean;
  items: Array<{
    dishId: string;
    name: string;
    quantity: number;
    veg_type: VegType;
    jain_friendly: boolean;
    allergens: unknown;
    allergensUncertain?: boolean;
  }>;
  total: number;
  restaurantIsOpen: boolean;
  restaurantName?: string;
  highValueThresholdInr?: number;
  highValueAcknowledged?: boolean;
  checkHighValueBlock?: boolean;
}

export class GuardrailService {
  private readonly highValueThresholdInr: number;

  constructor(highValueThresholdInr = DEFAULT_HIGH_VALUE_THRESHOLD_INR) {
    this.highValueThresholdInr = highValueThresholdInr;
  }

  public getHighValueThreshold(): number {
    return this.highValueThresholdInr;
  }

  public resolveEffectiveDiet(profileDiet: Diet, requestedDiet?: Diet): Diet {
    return resolveEffectiveDiet(profileDiet, requestedDiet);
  }

  public mergeAllergens(
    profileAllergens: readonly string[],
    extraAllergens?: readonly string[]
  ): string[] {
    return mergeAllergens(profileAllergens, extraAllergens);
  }

  public normalizeUserAllergens(allergens: readonly string[]): string[] {
    return normalizeUserAllergens(allergens);
  }

  public normalizeDishAllergens(raw: unknown) {
    return normalizeDishAllergens(raw);
  }

  public isDishDietCompatible(
    diet: Diet,
    dish: Pick<DishGuardrailSubject, "veg_type" | "jain_friendly">
  ): boolean {
    return isDishDietCompatible(diet, dish);
  }

  public validateDish(input: ValidateDishInput): GuardrailValidationResult {
    const issues: GuardrailIssue[] = [];
    const {
      userDiet,
      userAllergens,
      dish,
      restaurantIsOpen,
      restaurantName,
      quantity = 1,
    } = input;

    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 50) {
      issues.push({
        code: "INVALID_QUANTITY",
        severity: "block",
        dishId: dish.id,
        dishName: dish.name,
        message: "Quantity must be an integer between 1 and 50.",
      });
    }

    if (!restaurantIsOpen) {
      issues.push({
        code: "RESTAURANT_CLOSED",
        severity: "block",
        dishId: dish.id,
        dishName: dish.name,
        message: `${restaurantName ?? "This restaurant"} is currently closed and cannot accept orders.`,
      });
    }

    const dietCompatible = isDishDietCompatible(userDiet, dish);
    if (!dietCompatible) {
      const reason =
        userDiet === "jain"
          ? `${dish.name} is not marked Jain-friendly and cannot be ordered under a Jain diet.`
          : userDiet === "veg"
            ? `${dish.name} (${dish.veg_type}) is not allowed under a vegetarian diet.`
            : `${dish.name} (${dish.veg_type}) is not allowed under an eggetarian diet.`;
      issues.push({
        code: "DIET_VIOLATION",
        severity: "block",
        dishId: dish.id,
        dishName: dish.name,
        message: reason,
      });
    }

    const allergenCheck = checkAllergenConflicts(userAllergens, dish.allergens);
    const hasUserAllergens = normalizeUserAllergens(userAllergens).length > 0;
    const allergenCompatible = allergenCheck.conflicts.length === 0;

    if (!allergenCompatible) {
      issues.push({
        code: "ALLERGEN_CONFLICT",
        severity: "block",
        dishId: dish.id,
        dishName: dish.name,
        allergen: allergenCheck.conflicts.join(", "),
        message: `${dish.name} contains allergen(s) you avoid: ${allergenCheck.conflicts.join(", ")}.`,
      });
    }

    if (allergenCheck.uncertain) {
      issues.push({
        code: "ALLERGEN_DATA_UNCERTAIN",
        severity: hasUserAllergens ? "block" : "warn",
        dishId: dish.id,
        dishName: dish.name,
        message: hasUserAllergens
          ? `${dish.name} has missing or uncertain allergen metadata and is blocked to protect your allergy restrictions.`
          : `${dish.name} has missing or uncertain allergen metadata.`,
      });
    }

    const hasBlock = issues.some((i) => i.severity === "block");
    return {
      allowed: !hasBlock,
      issues,
      dietCompatible,
      allergenCompatible: allergenCompatible && !(hasUserAllergens && allergenCheck.uncertain),
      allergenUncertain: allergenCheck.uncertain,
      budgetCompatible: true,
      restaurantOpen: restaurantIsOpen,
      requiresHighValueConfirmation: false,
    };
  }

  public validateCart(input: ValidateCartInput): GuardrailValidationResult {
    const threshold = input.highValueThresholdInr ?? this.highValueThresholdInr;
    const issues: GuardrailIssue[] = [];
    const normalizedUserAllergens = normalizeUserAllergens(input.userAllergens);
    const hasUserAllergens = normalizedUserAllergens.length > 0;

    let dietCompatible = true;
    let allergenCompatible = true;
    let allergenUncertain = false;

    if (!input.restaurantIsOpen) {
      issues.push({
        code: "RESTAURANT_CLOSED",
        severity: "block",
        message: `${input.restaurantName ?? "The selected restaurant"} is currently closed and cannot accept orders.`,
      });
    }

    for (const item of input.items) {
      if (!isDishDietCompatible(input.userDiet, item)) {
        dietCompatible = false;
        issues.push({
          code: "DIET_VIOLATION",
          severity: "block",
          dishId: item.dishId,
          dishName: item.name,
          message:
            input.userDiet === "jain"
              ? `${item.name} is not Jain-friendly.`
              : `${item.name} (${item.veg_type}) violates your ${input.userDiet} diet.`,
        });
      }

      const check = checkAllergenConflicts(
        normalizedUserAllergens,
        item.allergensUncertain ? null : item.allergens
      );

      if (check.conflicts.length > 0) {
        allergenCompatible = false;
        issues.push({
          code: "ALLERGEN_CONFLICT",
          severity: "block",
          dishId: item.dishId,
          dishName: item.name,
          allergen: check.conflicts.join(", "),
          message: `${item.name} contains restricted allergen(s): ${check.conflicts.join(", ")}.`,
        });
      }

      if (check.uncertain || item.allergensUncertain) {
        allergenUncertain = true;
        if (hasUserAllergens) {
          allergenCompatible = false;
        }
        issues.push({
          code: "ALLERGEN_DATA_UNCERTAIN",
          severity: hasUserAllergens ? "block" : "warn",
          dishId: item.dishId,
          dishName: item.name,
          message: hasUserAllergens
            ? `${item.name} has missing/uncertain allergen data and cannot be guaranteed safe.`
            : `${item.name} has incomplete allergen metadata.`,
        });
      }
    }

    let budgetCompatible = true;
    if (
      input.userBudget !== undefined &&
      input.userBudget > 0 &&
      input.total > input.userBudget
    ) {
      budgetCompatible = false;
      issues.push({
        code: "BUDGET_EXCEEDED",
        severity: input.enforceBudget ? "block" : "warn",
        message: `Order total (₹${input.total}) exceeds your configured budget (₹${input.userBudget}).`,
      });
    }

    const requiresHighValueConfirmation = input.total > threshold;
    if (
      requiresHighValueConfirmation &&
      !input.highValueAcknowledged &&
      input.checkHighValueBlock
    ) {
      issues.push({
        code: "HIGH_VALUE_CONFIRMATION_REQUIRED",
        severity: "block",
        message: `Order total (₹${input.total}) exceeds ₹${threshold}. Explicit additional confirmation is required before placing this order.`,
      });
    } else if (requiresHighValueConfirmation && !input.highValueAcknowledged) {
      issues.push({
        code: "HIGH_VALUE_CONFIRMATION_REQUIRED",
        severity: "warn",
        message: `Order total (₹${input.total}) exceeds ₹${threshold}. You must give a separate explicit confirmation before the order can be placed.`,
      });
    }

    const hasBlock = issues.some((i) => i.severity === "block");
    return {
      allowed: !hasBlock,
      issues,
      dietCompatible,
      allergenCompatible,
      allergenUncertain,
      budgetCompatible,
      restaurantOpen: input.restaurantIsOpen,
      requiresHighValueConfirmation,
    };
  }
}
