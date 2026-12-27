import { normalizeAllergen } from "@twiggy/guardrails";
import { CITIES, CUISINES, type City, type Diet } from "@twiggy/shared";

/**
 * Checks whether the user's LATEST message is an explicit affirmative
 * approval to place a pending order preview.
 * Vague phrases ("looks good", "maybe", "what do you think?", "let me check")
 * MUST return false.
 */
export function isExplicitConfirmation(text: string): boolean {
  const cleaned = text
    .trim()
    .toLowerCase()
    .replace(/[!.,?।]+$/g, "")
    .replace(/\s+/g, " ");

  if (!cleaned) return false;

  // Explicit negatives / hedging always block placement
  if (
    /\b(no|nahi|not|don'?t|wait|maybe|perhaps|think|check|later|hold on|looks good|looks nice|seems fine|sounds good|might|could|should i|what do you|probably|change|swap|instead|add|remove|cancel)\b/.test(
      cleaned
    )
  ) {
    // Allow explicit "yes, don't wait, place it" is rare; safer to stay fail-closed.
    // Exception: "cancel" is handled separately as cancel intent.
    return false;
  }

  return /^(yes|yeah|yep|yup|sure|ok|okay|haan|han|ha|ji)(\s+(please|plz|bhai|genie|i\s+confirm|i\s+approve))?(\s+(place|confirm|proceed|order|go\s+ahead|book|submit|kar\s*do|kardo|karo))?/.test(
    cleaned
  ) &&
    /\b(place|confirm|proceed|order|go\s+ahead|kar\s*do|kardo|karo|submit|approve|yes\s+it|yes\s+order|yes\s+please|yes\s+confirm)\b/.test(
      cleaned
    )
    ? true
    : /^(confirm|confirm\s+order|proceed|place\s+(the\s+)?order|place\s+it|go\s+ahead|order\s+kar\s*do|order\s+kardo|haan\s+order\s+kar\s*do|yes\s+i\s+confirm(\s+.*)?|approve\s+(the\s+)?order)$/.test(
        cleaned
      );
}

export function isExplicitHighValueConfirmation(text: string): boolean {
  const cleaned = text.trim().toLowerCase();
  if (isExplicitConfirmation(text)) return true;
  if (
    /\b(no|nahi|don'?t|cancel|too\s+expensive|reduce|wait|maybe|check)\b/.test(
      cleaned
    )
  ) {
    return false;
  }
  return /\b(i\s+confirm|yes.*confirm|approve.*total|proceed.*above|haan.*confirm|confirm\s+high[\s-]?value|yes.*proceed|confirm.*₹?\d{4})\b/.test(
    cleaned
  );
}

export function isHinglish(text: string): boolean {
  return /\b(mujhe|chahiye|nahi|nhi|kar\s*do|kardo|khana|khaana|kitne|andar|ke\s+andar|teekha|tikha|haan|accha|achha|bhejo|dikhao|wala|wali|do\s+kar|bhai|yaar|kuch|hone)\b/i.test(
    text
  );
}

export interface ParsedConstraints {
  city?: City;
  cuisine?: string;
  diet?: Diet;
  allergens: string[];
  maxBudget?: number;
  maxEtaMinutes?: number;
  minSpiceLevel?: number;
  maxSpiceLevel?: number;
  minRating?: number;
  quantity?: number;
  explicitRestaurantId?: string;
  restaurantNumberHint?: string;
  searchQuery?: string;
  ordinalIndex?: number; // 0-based
  wantsVeg?: boolean;
  wantsLessSpicy?: boolean;
  wantsSpicy?: boolean;
  isBulkOrder?: boolean;
  isDirectDishRequest?: boolean;
  requestedDishPhrase?: string;
}

const NUMBER_WORDS: Record<string, number> = {
  one: 1,
  ek: 1,
  two: 2,
  do: 2,
  three: 3,
  teen: 3,
  four: 4,
  char: 4,
  five: 5,
  paanch: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  das: 10,
};

export function parseNaturalConstraints(text: string): ParsedConstraints {
  const lower = text.toLowerCase();
  const out: ParsedConstraints = { allergens: [] };

  // City
  for (const city of CITIES) {
    if (lower.includes(city.toLowerCase())) {
      out.city = city;
      break;
    }
  }

  // Cuisine
  for (const cuisine of CUISINES) {
    const cLow = cuisine.toLowerCase();
    if (
      lower.includes(cLow) ||
      (cuisine === "Desserts" && /\b(dessert|desserts|sweet|sweets|mithai)\b/.test(lower))
    ) {
      out.cuisine = cuisine;
      break;
    }
  }

  // Diet hints
  if (/\bjain\b/.test(lower)) out.diet = "jain";
  else if (/\beggetarian\b/.test(lower)) out.diet = "eggetarian";
  else if (/\b(vegetarian|veg)\b/.test(lower) && !/\bnon[\s-]?veg\b/.test(lower)) {
    out.diet = "veg";
    out.wantsVeg = true;
  }

  // Allergen mentions ("no peanuts", "without dairy", "allergic to soy", "gluten free")
  const allergenKeywords: Array<{ rx: RegExp; canonical: string }> = [
    { rx: /\b(no\s+|without\s+|avoid\s+|allergic\s+to\s+|free\s+of\s+)?(peanuts?|groundnuts?|mungfali)\b.*?(nahi|free|avoid|no|without|allergic)|\b(no|without|avoid|allergic\s+to)\s+(peanuts?|groundnuts?|mungfali)\b/i, canonical: "peanut" },
    { rx: /\b(no|without|avoid|allergic\s+to)\s+(dairy|milk|lactose)\b|\bdairy[\s-]?free\b/i, canonical: "dairy" },
    { rx: /\b(no|without|avoid|allergic\s+to)\s+(gluten|wheat)\b|\bgluten[\s-]?free\b/i, canonical: "gluten" },
    { rx: /\b(no|without|avoid|allergic\s+to)\s+(soy|soya|soybean)\b|\bsoy[\s-]?free\b/i, canonical: "soy" },
    { rx: /\b(no|without|avoid|allergic\s+to)\s+(eggs?|anda)\b|\begg[\s-]?free\b/i, canonical: "egg" },
    { rx: /\b(no|without|avoid|allergic\s+to)\s+(shellfish|prawns?|shrimp)\b|\bshellfish[\s-]?free\b/i, canonical: "shellfish" },
    { rx: /\b(no|without|avoid|allergic\s+to)\s+(tree[\s-]?nuts?|nuts?|cashews?|almonds?)\b|\bnut[\s-]?free\b/i, canonical: "tree_nut" },
  ];
  for (const rule of allergenKeywords) {
    if (rule.rx.test(lower)) out.allergens.push(rule.canonical);
  }
  const allergicMatch = lower.match(/allergic\s+to\s+([a-z_\s]+?)(?:[,.;]|$|\band\b)/);
  if (allergicMatch?.[1]) {
    const norm = normalizeAllergen(allergicMatch[1]);
    if (norm && !out.allergens.includes(norm)) out.allergens.push(norm);
  }

  // Budget ("under 300", "under ₹350", "below 200", "₹300 ke andar", "within 400")
  const budgetMatch =
    lower.match(/(?:under|below|within|less\s+than|max|upto|up\s+to)\s*(?:₹|rs\.?|inr)?\s*(\d{2,5})/i) ??
    lower.match(/(?:₹|rs\.?|inr)\s*(\d{2,5})\s*(?:ke\s+andar|budget|max|or\s+less)/i);
  if (budgetMatch?.[1]) {
    out.maxBudget = Number.parseInt(budgetMatch[1], 10);
  }

  // ETA ("in 30 minutes", "within 25 min", "under 30 mins")
  const etaMatch = lower.match(
    /(?:in|within|under|arrives?\s+in)\s*(\d{1,3})\s*(?:min|mins|minute|minutes)/i
  );
  if (etaMatch?.[1]) {
    out.maxEtaMinutes = Number.parseInt(etaMatch[1], 10);
  }

  // Spice
  if (/\b(less\s+spicy|mild|not\s+spicy|low\s+spice|kam\s+teekha|light)\b/.test(lower)) {
    out.maxSpiceLevel = 2;
    out.wantsLessSpicy = true;
  } else if (/\b(extra\s+spicy|very\s+spicy|bahut\s+teekha|fiery)\b/.test(lower)) {
    out.minSpiceLevel = 4;
    out.wantsSpicy = true;
  } else if (/\b(spicy|teekha|tikha|hot)\b/.test(lower)) {
    out.minSpiceLevel = 3;
    out.wantsSpicy = true;
  }

  // Rating ("above 4.5", "rating >= 4")
  const ratingMatch = lower.match(/(?:rating|rated|above)\s*([3-5](?:\.\d)?)/);
  if (ratingMatch?.[1]) out.minRating = Number.parseFloat(ratingMatch[1]);

  // Explicit quantity ("order 10 paneer biryanis", "for two", "make it two", "2 plates")
  const numQtyMatch = lower.match(/\b(?:order|add|get|want|make\s+it|set\s+to)\s+(\d{1,2})\b/);
  const forWordMatch = lower.match(
    /\b(?:for|make\s+it|set\s+(?:it\s+)?to)\s+(one|two|three|four|five|six|seven|eight|nine|ten|ek|do|teen|char|paanch|das|\d{1,2})\b/
  );
  const wordBeforeFood = lower.match(
    /\b(two|three|four|five|six|seven|eight|nine|ten|\d{1,2})\s+(?:plates?|bowls?|orders?|biryanis?|dosas?|curries|meals?|items?)\b/
  );
  if (numQtyMatch?.[1]) {
    out.quantity = Number.parseInt(numQtyMatch[1], 10);
  } else if (forWordMatch?.[1]) {
    out.quantity =
      NUMBER_WORDS[forWordMatch[1]] ?? Number.parseInt(forWordMatch[1], 10);
  } else if (wordBeforeFood?.[1]) {
    out.quantity =
      NUMBER_WORDS[wordBeforeFood[1]] ?? Number.parseInt(wordBeforeFood[1], 10);
  } else if (/\bdo\s+kar\s*do\b/.test(lower)) {
    out.quantity = 2;
  }

  if (out.quantity && out.quantity >= 5) {
    out.isBulkOrder = true;
  }

  // Ordinal / numbered option reference ("add the third one", "add option 3", "add #3", "add 3", "pick 4")
  if (/\b(first|1st|pehla|pehle)\b/.test(lower)) out.ordinalIndex = 0;
  else if (/\b(second|2nd|dusra|doosra)\b/.test(lower)) out.ordinalIndex = 1;
  else if (/\b(third|3rd|teesra|tisra)\b/.test(lower)) out.ordinalIndex = 2;
  else if (/\b(fourth|4th|chautha)\b/.test(lower)) out.ordinalIndex = 3;
  else if (/\b(fifth|5th|paanchva|panchva)\b/.test(lower)) out.ordinalIndex = 4;
  else {
    const optMatch = lower.match(
      /\b(?:add|pick|choose|select|take|get|order)\s+(?:option|item|number|no\.?|#)\s*(\d{1,2})\b|\b(?:option|item|#)\s*(\d{1,2})\b|^(?:add|pick|choose|select|take)\s+(\d{1,2})\s*[!.?]*$/i
    );
    const rawNum = optMatch?.[1] ?? optMatch?.[2] ?? optMatch?.[3];
    if (rawNum) {
      const idx = Number.parseInt(rawNum, 10) - 1;
      if (idx >= 0 && idx < 20) {
        out.ordinalIndex = idx;
        // Avoid misinterpreting "add 3" / "add option 3" as quantity=3
        if (!wordBeforeFood && !forWordMatch) {
          out.quantity = undefined;
          out.isBulkOrder = false;
        }
      }
    }
  }

  // Restaurant ID or named number (e.g. "R007", "Spice House 7")
  const restIdMatch = text.match(/\b(R\d{3,})\b/i);
  if (restIdMatch?.[1]) {
    out.explicitRestaurantId = restIdMatch[1].toUpperCase();
  }
  const restFromMatch = text.match(
    /\bfrom\s+([A-Za-z][A-Za-z\s]{1,30}?\s+(\d{1,3}))\b/i
  );
  if (restFromMatch?.[2]) {
    out.restaurantNumberHint = restFromMatch[2];
    if (!out.explicitRestaurantId) {
      out.explicitRestaurantId = `R${restFromMatch[2].padStart(3, "0")}`;
    }
  }

  // Notable dish phrases
  const dishMatches: Array<{ rx: RegExp; phrase: string; direct: boolean }> = [
    { rx: /\bprawn\s+curry\b/i, phrase: "prawn curry", direct: true },
    { rx: /\begg\s+fried\s+rice\b/i, phrase: "egg fried rice", direct: true },
    { rx: /\bpaneer\s+biryani(?:s)?\b/i, phrase: "paneer biryani", direct: true },
    { rx: /\bchicken\s+biryani(?:s)?\b/i, phrase: "chicken biryani", direct: true },
    { rx: /\bveg\s+biryani(?:s)?\b/i, phrase: "veg biryani", direct: true },
    { rx: /\bbiryani(?:s)?\b/i, phrase: "biryani", direct: true },
    { rx: /\bmasala\s+dosa\b/i, phrase: "masala dosa", direct: true },
    { rx: /\bdosa\b/i, phrase: "dosa", direct: true },
    { rx: /\bpaneer\b/i, phrase: "paneer", direct: true },
    { rx: /\bchicken\b/i, phrase: "chicken", direct: true },
    { rx: /\bprawn(?:s)?\b/i, phrase: "prawn", direct: true },
    { rx: /\bchole\b/i, phrase: "chole", direct: true },
    { rx: /\bpav\s+bhaji\b/i, phrase: "pav bhaji", direct: true },
    { rx: /\bpani\s+puri\b/i, phrase: "pani puri", direct: true },
    { rx: /\bidli\b/i, phrase: "idli", direct: true },
    { rx: /\bnoodles\b/i, phrase: "noodles", direct: true },
    { rx: /\bfried\s+rice\b/i, phrase: "fried rice", direct: true },
    { rx: /\bmanchurian\b/i, phrase: "manchurian", direct: true },
    { rx: /\bbrownie\b/i, phrase: "brownie", direct: true },
    { rx: /\brasmalai\b/i, phrase: "rasmalai", direct: true },
    { rx: /\bgulab\s+jamun\b/i, phrase: "gulab jamun", direct: true },
    { rx: /\bkhichdi\b/i, phrase: "khichdi", direct: true },
    { rx: /\bsalad\b/i, phrase: "salad", direct: true },
  ];

  for (const dm of dishMatches) {
    if (dm.rx.test(lower)) {
      out.requestedDishPhrase = dm.phrase;
      out.isDirectDishRequest = dm.direct;
      out.searchQuery = dm.phrase;
      break;
    }
  }

  if (!out.searchQuery && out.cuisine) {
    out.searchQuery = out.cuisine === "Desserts" ? "dessert" : out.cuisine;
  }

  // When searching for a specific dish phrase (e.g. "paneer biryani"), avoid
  // over-constraining by restaurant cuisine label so cross-cuisine dishes match.
  if (out.isDirectDishRequest && out.requestedDishPhrase) {
    out.cuisine = undefined;
  }

  return out;
}

/**
 * Checks whether a requested dish phrase explicitly names an ingredient that
 * conflicts with any of the authenticated user's allergen restrictions
 * (e.g. "egg fried rice" for egg allergy, "prawn curry" for shellfish allergy).
 */
export function findAllergenConflictInPhrase(
  phrase: string | undefined,
  userAllergens: readonly string[]
): string[] {
  if (!phrase || userAllergens.length === 0) return [];
  const normalizedUser = new Set(
    userAllergens.map(normalizeAllergen).filter(Boolean)
  );
  const words = phrase
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 2);
  const conflicts = new Set<string>();
  for (const w of words) {
    const canonical = normalizeAllergen(w);
    if (canonical && normalizedUser.has(canonical)) {
      conflicts.add(canonical);
    }
  }
  return Array.from(conflicts);
}
