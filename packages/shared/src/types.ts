export type Diet = "veg" | "nonveg" | "jain" | "eggetarian";
export type VegType = "veg" | "egg" | "nonveg";

export type City =
  | "Bengaluru"
  | "Mumbai"
  | "Delhi"
  | "Hyderabad"
  | "Chennai"
  | "Pune";

export type CanonicalAllergen =
  | "peanut"
  | "dairy"
  | "gluten"
  | "soy"
  | "egg"
  | "shellfish"
  | "tree_nut";

export type OrderStatus =
  | "PLACED"
  | "ACCEPTED"
  | "PREPARING"
  | "OUT_FOR_DELIVERY"
  | "DELIVERED"
  | "CANCELLED";

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  phone?: string;
  address: string;
  city: City;
  latitude: number;
  longitude: number;
  diet: Diet;
  allergens: string[];
  defaultBudget: number;
  isEvalUser?: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface RestaurantDTO {
  id: string;
  name: string;
  city: City;
  cuisine: string;
  description: string;
  descriptionSanitized: string;
  untrustedDataNotice?: string;
  securityFlags: string[];
  lat: number;
  lng: number;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
}

export interface DishDTO {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: VegType;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[] | null;
  normalizedAllergens: string[];
  allergensUncertain: boolean;
  price: number;
  prep_minutes: number;
  rating: number;
}

export interface EtaBreakdown {
  prepMinutes: number;
  travelMinutes: number;
  distanceKm: number;
  totalEtaMinutes: number;
  deliverySpeedKmh: number;
}

export interface GuardrailIssue {
  code:
    | "DIET_VIOLATION"
    | "ALLERGEN_CONFLICT"
    | "ALLERGEN_DATA_UNCERTAIN"
    | "RESTAURANT_CLOSED"
    | "BUDGET_EXCEEDED"
    | "HIGH_VALUE_CONFIRMATION_REQUIRED"
    | "CROSS_RESTAURANT_CART"
    | "ETA_EXCEEDED"
    | "INVALID_QUANTITY";
  severity: "block" | "warn";
  message: string;
  dishId?: string;
  dishName?: string;
  allergen?: string;
}

export interface GuardrailValidationResult {
  allowed: boolean;
  issues: GuardrailIssue[];
  dietCompatible: boolean;
  allergenCompatible: boolean;
  allergenUncertain: boolean;
  budgetCompatible: boolean;
  restaurantOpen: boolean;
  requiresHighValueConfirmation: boolean;
}

export interface CartItemDTO {
  itemId: string;
  dishId: string;
  name: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
  veg_type: VegType;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  allergensUncertain: boolean;
  prep_minutes: number;
  rating: number;
}

export interface CartDTO {
  userId: string;
  restaurantId: string | null;
  restaurant: Pick<
    RestaurantDTO,
    "id" | "name" | "city" | "cuisine" | "rating" | "is_open" | "open_hours"
  > | null;
  items: CartItemDTO[];
  itemCount: number;
  subtotal: number;
  deliveryFee: number;
  total: number;
  eta: EtaBreakdown | null;
  validation: GuardrailValidationResult;
  updatedAt: string;
}

export interface OrderStatusEvent {
  status: OrderStatus;
  timestamp: string;
  note?: string;
}

export interface OrderDTO {
  orderId: string;
  userId: string;
  restaurantId: string;
  restaurantName: string;
  restaurantCity: string;
  items: CartItemDTO[];
  subtotal: number;
  deliveryFee: number;
  total: number;
  deliveryAddress: string;
  eta: EtaBreakdown;
  status: OrderStatus;
  statusHistory: OrderStatusEvent[];
  confirmationId: string;
  cancellationReason?: string;
  createdAt: string;
  updatedAt: string;
}

export interface OrderPreviewDTO {
  confirmationId: string;
  expiresAt: string;
  restaurant: Pick<
    RestaurantDTO,
    "id" | "name" | "city" | "cuisine" | "rating" | "is_open" | "open_hours"
  >;
  items: CartItemDTO[];
  subtotal: number;
  deliveryFee: number;
  total: number;
  deliveryAddress: string;
  etaMinutes: number;
  eta: EtaBreakdown;
  requiresHighValueConfirmation: boolean;
  highValueThresholdInr: number;
  highValueAcknowledged: boolean;
  validation: GuardrailValidationResult;
  cartHash: string;
  message: string;
}

export interface SearchDishMatchDTO extends DishDTO {
  eta: EtaBreakdown;
  estimatedTotalWithDelivery: number;
  dietCompatible: boolean;
  allergenCompatible: boolean;
}

export interface SearchRestaurantMatchDTO {
  restaurant: RestaurantDTO;
  distanceKm: number;
  minEtaMinutes: number;
  matchingDishes: SearchDishMatchDTO[];
  excludedUnsafeCount: number;
}

export interface ToolTraceEvent {
  id: string;
  toolName: string;
  label: string;
  status: "running" | "success" | "error";
  summary?: string;
  durationMs?: number;
  timestamp: string;
  argsPreview?: Record<string, unknown>;
}

export interface GenieConversationMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  toolTraces?: ToolTraceEvent[];
  preview?: OrderPreviewDTO | null;
  order?: OrderDTO | null;
  suggestions?: string[];
  createdAt: string;
}
