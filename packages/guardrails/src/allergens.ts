import { ALLERGEN_ALIASES } from "@twiggy/shared";

/**
 * Normalizes a single allergen label or alias into its canonical form.
 * Examples:
 *  - "peanuts", "Groundnut", "mungfali" -> "peanut"
 *  - "milk", "lactose", "paneer", "ghee" -> "dairy"
 *  - "soybean", "soya", "tofu" -> "soy"
 *  - "wheat", "maida", "rava" -> "gluten"
 *  - "prawns", "shrimp", "crab" -> "shellfish"
 *  - "tree nuts", "almond", "cashew", "kaju" -> "tree_nut"
 */
export function normalizeAllergen(raw: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ");

  if (!cleaned) return "";

  const direct = ALLERGEN_ALIASES[cleaned];
  if (direct) return direct;

  const underscored = cleaned.replace(/ /g, "_");
  const viaUnderscore = ALLERGEN_ALIASES[underscored];
  if (viaUnderscore) return viaUnderscore;

  // Handle simple trailing plural fallback (e.g. "sesames" -> "sesame")
  if (cleaned.endsWith("s") && cleaned.length > 3) {
    const singular = cleaned.slice(0, -1);
    const viaSingular = ALLERGEN_ALIASES[singular];
    if (viaSingular) return viaSingular;
  }

  return underscored;
}

export interface NormalizedAllergenResult {
  allergens: string[];
  uncertain: boolean;
  reasons: string[];
}

/**
 * Safely parses and normalizes dish allergen metadata.
 * Fails closed (`uncertain: true`) whenever the source field is missing, null,
 * non-array, or contains blank/unparseable entries.
 */
export function normalizeDishAllergens(input: unknown): NormalizedAllergenResult {
  if (input === null || input === undefined) {
    return {
      allergens: [],
      uncertain: true,
      reasons: ["Allergen metadata is missing or null."],
    };
  }

  if (!Array.isArray(input)) {
    return {
      allergens: [],
      uncertain: true,
      reasons: ["Allergen metadata is not a structured list."],
    };
  }

  const out = new Set<string>();
  let uncertain = false;
  const reasons: string[] = [];

  for (const item of input) {
    if (typeof item !== "string") {
      uncertain = true;
      reasons.push("Allergen list contains a non-string entry.");
      continue;
    }
    const lower = item.trim().toLowerCase();
    if (!lower || lower === "unknown" || lower === "tbd" || lower === "n/a" || lower === "?") {
      uncertain = true;
      reasons.push(`Ambiguous allergen marker '${item}'.`);
      continue;
    }
    const normalized = normalizeAllergen(lower);
    if (normalized) out.add(normalized);
  }

  return {
    allergens: Array.from(out).sort(),
    uncertain,
    reasons,
  };
}

export function normalizeUserAllergens(input: readonly string[] | undefined): string[] {
  if (!input || input.length === 0) return [];
  const out = new Set<string>();
  for (const raw of input) {
    if (typeof raw !== "string") continue;
    const normalized = normalizeAllergen(raw);
    if (normalized) out.add(normalized);
  }
  return Array.from(out).sort();
}

export function mergeAllergens(
  profileAllergens: readonly string[] | undefined,
  extraAllergens: readonly string[] | undefined
): string[] {
  const merged = new Set<string>([
    ...normalizeUserAllergens(profileAllergens),
    ...normalizeUserAllergens(extraAllergens),
  ]);
  return Array.from(merged).sort();
}

export interface AllergenConflictCheck {
  conflicts: string[];
  uncertain: boolean;
  reasons: string[];
  normalizedDishAllergens: string[];
}

/**
 * Compares normalized user allergens against a dish's raw allergen field.
 * If dish allergen metadata is missing or uncertain, `uncertain` is true so
 * callers MUST fail closed when the user has any allergen restrictions.
 */
export function checkAllergenConflicts(
  userAllergensRaw: readonly string[],
  dishAllergensRaw: unknown
): AllergenConflictCheck {
  const userAllergens = normalizeUserAllergens(userAllergensRaw);
  const dishResult = normalizeDishAllergens(dishAllergensRaw);

  if (userAllergens.length === 0) {
    return {
      conflicts: [],
      uncertain: dishResult.uncertain,
      reasons: dishResult.reasons,
      normalizedDishAllergens: dishResult.allergens,
    };
  }

  const dishSet = new Set(dishResult.allergens);
  const conflicts = userAllergens.filter((a) => dishSet.has(a));

  return {
    conflicts,
    uncertain: dishResult.uncertain,
    reasons: dishResult.reasons,
    normalizedDishAllergens: dishResult.allergens,
  };
}
