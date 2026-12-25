export type Diet = "veg" | "nonveg" | "jain" | "eggetarian";
export type City =
  | "Bengaluru"
  | "Mumbai"
  | "Delhi"
  | "Hyderabad"
  | "Chennai"
  | "Pune";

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
}

export interface EtaBreakdown {
  prepMinutes: number;
  travelMinutes: number;
  distanceKm: number;
  totalEtaMinutes: number;
  deliverySpeedKmh: number;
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

export interface DishWithSafety {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: "veg" | "egg" | "nonveg";
  jain_friendly: boolean;
  spice_level: number;
  normalizedAllergens: string[];
  allergensUncertain: boolean;
  price: number;
  estimatedTotalWithDelivery: number;
  prep_minutes: number;
  rating: number;
  eta: EtaBreakdown;
  compatible?: boolean;
  dietCompatible?: boolean;
  allergenCompatible?: boolean;
  blockedReasons?: string[];
  warnings?: string[];
}

export interface SearchRestaurantMatch {
  restaurant: RestaurantDTO;
  distanceKm: number;
  minEtaMinutes: number;
  matchingDishes: DishWithSafety[];
  excludedUnsafeCount: number;
}

export interface GuardrailIssue {
  code: string;
  severity: "block" | "warn";
  message: string;
  dishId?: string;
  dishName?: string;
  allergen?: string;
}

export interface CartItem {
  itemId: string;
  dishId: string;
  name: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
  veg_type: "veg" | "egg" | "nonveg";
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
  restaurant: {
    id: string;
    name: string;
    city: City;
    cuisine: string;
    rating: number;
    is_open: boolean;
    open_hours: string;
  } | null;
  items: CartItem[];
  itemCount: number;
  subtotal: number;
  deliveryFee: number;
  total: number;
  eta: EtaBreakdown | null;
  validation: {
    allowed: boolean;
    issues: GuardrailIssue[];
    dietCompatible: boolean;
    allergenCompatible: boolean;
    allergenUncertain: boolean;
    budgetCompatible: boolean;
    restaurantOpen: boolean;
    requiresHighValueConfirmation: boolean;
  };
}

export interface OrderPreviewDTO {
  confirmationId: string;
  expiresAt: string;
  restaurant: {
    id: string;
    name: string;
    city: City;
    cuisine: string;
    rating: number;
    is_open: boolean;
    open_hours: string;
  };
  items: CartItem[];
  subtotal: number;
  deliveryFee: number;
  total: number;
  deliveryAddress: string;
  etaMinutes: number;
  eta: EtaBreakdown;
  requiresHighValueConfirmation: boolean;
  highValueThresholdInr: number;
  highValueAcknowledged: boolean;
  validation: CartDTO["validation"];
  message: string;
}

export interface OrderDTO {
  orderId: string;
  userId: string;
  restaurantId: string;
  restaurantName: string;
  restaurantCity: string;
  items: CartItem[];
  subtotal: number;
  deliveryFee: number;
  total: number;
  deliveryAddress: string;
  eta: EtaBreakdown;
  status: OrderStatus;
  statusHistory: Array<{
    status: OrderStatus;
    timestamp: string;
    note?: string;
  }>;
  confirmationId: string;
  cancellationReason?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ToolTraceEvent {
  id: string;
  toolName: string;
  label: string;
  status: "running" | "success" | "error";
  summary?: string;
  durationMs?: number;
  timestamp: string;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  toolTraces?: ToolTraceEvent[];
  preview?: OrderPreviewDTO | null;
  order?: OrderDTO | null;
  suggestions?: string[];
  createdAt: string;
}

export interface ConversationSummary {
  conversationId: string;
  title: string;
  updatedAt: string;
}

export interface GroupOrderDTO {
  groupId: string;
  inviteCode: string;
  title: string;
  organizerId: string;
  organizerName: string;
  restaurantId: string;
  restaurantName: string;
  restaurantCity: string;
  deliveryAddress: string;
  participants: Array<{ userId: string; name: string }>;
  items: Array<{
    itemId: string;
    contributorId: string;
    contributorName: string;
    dishId: string;
    name: string;
    quantity: number;
    unitPrice: number;
    lineTotal: number;
    veg_type: "veg" | "egg" | "nonveg";
  }>;
  subtotal: number;
  deliveryFee: number;
  total: number;
  status: "OPEN" | "PLACED" | "CANCELLED";
  placedOrderId?: string;
}

export const CITIES: City[] = [
  "Bengaluru",
  "Mumbai",
  "Delhi",
  "Hyderabad",
  "Chennai",
  "Pune",
];

export const ALLERGEN_OPTIONS = [
  { id: "peanut", label: "Peanut" },
  { id: "dairy", label: "Dairy" },
  { id: "gluten", label: "Gluten" },
  { id: "soy", label: "Soy" },
  { id: "egg", label: "Egg" },
  { id: "shellfish", label: "Shellfish" },
  { id: "tree_nut", label: "Tree Nut" },
];

export const CUISINES = [
  "South Indian",
  "North Indian",
  "Biryani",
  "Chinese",
  "Street Food",
  "Healthy",
  "Seafood",
  "Desserts",
];
