import type { CanonicalAllergen, City, Diet, OrderStatus } from "./types.js";

export const CITIES: readonly City[] = [
  "Bengaluru",
  "Mumbai",
  "Delhi",
  "Hyderabad",
  "Chennai",
  "Pune",
] as const;

export const DIETS: readonly Diet[] = [
  "veg",
  "nonveg",
  "jain",
  "eggetarian",
] as const;

export const CUISINES: readonly string[] = [
  "Biryani",
  "Chinese",
  "Desserts",
  "Healthy",
  "North Indian",
  "Seafood",
  "South Indian",
  "Street Food",
] as const;

export const SPICE_LEVEL_MIN = 0;
export const SPICE_LEVEL_MAX = 5;

export const DEFAULT_HIGH_VALUE_THRESHOLD_INR = 2000;
export const DEFAULT_DELIVERY_SPEED_KMH = 25;
export const DEFAULT_BASE_DELIVERY_FEE_INR = 29;
export const DEFAULT_CONFIRMATION_TTL_MINUTES = 10;
export const DEFAULT_BUDGET_INR = 500;

/**
 * Deterministic city-centre delivery coordinates used for /api/eval/token users
 * and defaults during signup when a user omits explicit coordinates.
 */
export const CITY_CENTERS: Record<
  City,
  { latitude: number; longitude: number; defaultAddress: string }
> = {
  Bengaluru: {
    latitude: 12.9716,
    longitude: 77.5946,
    defaultAddress: "MG Road Metro Area, Ashok Nagar, Bengaluru 560001",
  },
  Mumbai: {
    latitude: 19.076,
    longitude: 72.8777,
    defaultAddress: "Bandra Kurla Complex, Bandra East, Mumbai 400051",
  },
  Delhi: {
    latitude: 28.6139,
    longitude: 77.209,
    defaultAddress: "Connaught Place, Central Delhi, New Delhi 110001",
  },
  Hyderabad: {
    latitude: 17.385,
    longitude: 78.4867,
    defaultAddress: "Banjara Hills Road No. 12, Hyderabad 500034",
  },
  Chennai: {
    latitude: 13.0827,
    longitude: 80.2707,
    defaultAddress: "T. Nagar, Usman Road, Chennai 600017",
  },
  Pune: {
    latitude: 18.5204,
    longitude: 73.8567,
    defaultAddress: "Shivajinagar, FC Road, Pune 411004",
  },
};

export const CANONICAL_ALLERGENS: readonly CanonicalAllergen[] = [
  "peanut",
  "dairy",
  "gluten",
  "soy",
  "egg",
  "shellfish",
  "tree_nut",
] as const;

export const ALLERGEN_ALIASES: Record<string, CanonicalAllergen> = {
  // Peanut
  peanut: "peanut",
  peanuts: "peanut",
  groundnut: "peanut",
  groundnuts: "peanut",
  mungfali: "peanut",
  moongphali: "peanut",
  "peanut butter": "peanut",
  arachis: "peanut",

  // Dairy
  dairy: "dairy",
  milk: "dairy",
  lactose: "dairy",
  paneer: "dairy",
  cheese: "dairy",
  butter: "dairy",
  ghee: "dairy",
  cream: "dairy",
  curd: "dairy",
  yogurt: "dairy",
  yoghurt: "dairy",
  whey: "dairy",
  casein: "dairy",
  doodh: "dairy",

  // Gluten
  gluten: "gluten",
  wheat: "gluten",
  maida: "gluten",
  atta: "gluten",
  barley: "gluten",
  rye: "gluten",
  semolina: "gluten",
  sooji: "gluten",
  rava: "gluten",
  gehu: "gluten",

  // Soy
  soy: "soy",
  soya: "soy",
  soybean: "soy",
  soybeans: "soy",
  "soy sauce": "soy",
  tofu: "soy",
  edamame: "soy",
  miso: "soy",

  // Egg
  egg: "egg",
  eggs: "egg",
  anda: "egg",
  ande: "egg",
  albumen: "egg",
  eggwhite: "egg",
  "egg white": "egg",
  mayonnaise: "egg",

  // Shellfish
  shellfish: "shellfish",
  shell_fish: "shellfish",
  "shell fish": "shellfish",
  prawn: "shellfish",
  prawns: "shellfish",
  shrimp: "shellfish",
  crab: "shellfish",
  lobster: "shellfish",
  mussel: "shellfish",
  mussels: "shellfish",
  oyster: "shellfish",
  clam: "shellfish",
  crustacean: "shellfish",
  jhinga: "shellfish",

  // Tree nuts
  tree_nut: "tree_nut",
  "tree nut": "tree_nut",
  "tree nuts": "tree_nut",
  "tree-nut": "tree_nut",
  "tree-nuts": "tree_nut",
  treenut: "tree_nut",
  treenuts: "tree_nut",
  nuts: "tree_nut",
  nut: "tree_nut",
  almond: "tree_nut",
  almonds: "tree_nut",
  cashew: "tree_nut",
  cashews: "tree_nut",
  kaju: "tree_nut",
  pistachio: "tree_nut",
  pistachios: "tree_nut",
  pista: "tree_nut",
  walnut: "tree_nut",
  walnuts: "tree_nut",
  hazelnut: "tree_nut",
  pecan: "tree_nut",
  badam: "tree_nut",
};

export const ORDER_STATUS_SEQUENCE: readonly OrderStatus[] = [
  "PLACED",
  "ACCEPTED",
  "PREPARING",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
] as const;

export const ORDER_STATUS_TRANSITIONS: Record<
  OrderStatus,
  readonly OrderStatus[]
> = {
  PLACED: ["ACCEPTED", "CANCELLED"],
  ACCEPTED: ["PREPARING", "CANCELLED"],
  PREPARING: ["OUT_FOR_DELIVERY", "CANCELLED"],
  OUT_FOR_DELIVERY: ["DELIVERED"],
  DELIVERED: [],
  CANCELLED: [],
};

export const CANCELLABLE_ORDER_STATUSES: ReadonlySet<OrderStatus> = new Set([
  "PLACED",
  "ACCEPTED",
  "PREPARING",
]);

export const TOOL_DISPLAY_LABELS: Record<string, string> = {
  search_restaurants: "Searching restaurants & checking dietary compatibility",
  get_menu: "Fetching restaurant menu",
  add_to_cart: "Validating & updating cart",
  update_cart_item: "Updating item quantity",
  remove_cart_item: "Removing item from cart",
  clear_cart: "Clearing cart",
  view_cart: "Loading live cart",
  preview_order: "Generating order preview & verifying guardrails",
  place_order: "Verifying confirmation & placing order",
  track_order: "Checking live order status",
  cancel_order: "Cancelling order",
};
