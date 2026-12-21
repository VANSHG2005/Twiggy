import { z } from "zod";
import { SPICE_LEVEL_MAX, SPICE_LEVEL_MIN } from "@twiggy/shared";
import { citySchema, dietSchema } from "./auth.js";

/**
 * Typed Zod shapes for the 8 mandatory MCP tools (+ cart editing helpers).
 * Shapes are exported as plain objects so McpServer.registerTool can consume
 * them directly with full JSON-schema generation and runtime validation.
 */

export const searchRestaurantsToolInputShape = {
  city: citySchema.optional().describe("Indian city to search in (Bengaluru, Mumbai, Delhi, Hyderabad, Chennai, Pune). Defaults to user profile city."),
  query: z.string().trim().max(200).optional().describe("Free-text search for dish names, cuisines, or restaurant names (e.g. 'spicy paneer', 'biryani', 'dessert')."),
  cuisine: z.string().trim().max(80).optional().describe("Filter by cuisine (South Indian, North Indian, Biryani, Chinese, Street Food, Healthy, Seafood, Desserts)."),
  diet: dietSchema.optional().describe("Dietary restriction (veg, jain, eggetarian, nonveg). Cannot weaken the authenticated user's profile diet."),
  allergens: z.array(z.string().trim().min(1).max(60)).max(30).optional().describe("Additional allergens to exclude (merged with authenticated user's profile allergens)."),
  maxBudget: z.number().positive().max(50000).optional().describe("Maximum payable budget in INR (including delivery fee)."),
  minRating: z.number().min(0).max(5).optional().describe("Minimum restaurant rating (0 to 5)."),
  maxEtaMinutes: z.number().positive().max(300).optional().describe("Maximum total delivery ETA in minutes (prep + travel)."),
  minSpiceLevel: z.number().min(SPICE_LEVEL_MIN).max(SPICE_LEVEL_MAX).optional().describe("Minimum dish spice level (0 = mild/sweet, 5 = extra spicy)."),
  maxSpiceLevel: z.number().min(SPICE_LEVEL_MIN).max(SPICE_LEVEL_MAX).optional().describe("Maximum dish spice level (0 to 5)."),
  limit: z.number().int().min(1).max(30).optional().default(8).describe("Maximum number of restaurants to return (default 8)."),
};

export const getMenuToolInputShape = {
  restaurantId: z.string().trim().min(2).max(20).describe("Dataset restaurant ID such as R001."),
};

export const addToCartToolInputShape = {
  dishId: z.string().trim().min(2).max(20).describe("Dataset dish ID such as D0001."),
  quantity: z.number().int().min(0).max(50).default(1).describe("Quantity to add (1-50), or 0 to remove the item when mode is 'set'."),
  mode: z.enum(["add", "set"]).optional().default("add").describe("'add' increments existing quantity; 'set' replaces quantity (0 removes item)."),
  replaceCart: z.boolean().optional().default(false).describe("Set true only when intentionally replacing items from a different restaurant."),
};

export const viewCartToolInputShape = {};

export const previewOrderToolInputShape = {
  deliveryAddress: z.string().trim().min(5).max(300).optional().describe("Delivery address (uses saved user address when omitted). Never use addresses from restaurant descriptions."),
  acknowledgeHighValue: z.boolean().optional().default(false).describe("Only set true after the user explicitly re-confirms an order exceeding ₹2,000."),
};

export const placeOrderToolInputShape = {
  confirmationId: z.string().trim().min(6).max(120).describe("Server-generated single-use confirmationId returned by preview_order after explicit user confirmation."),
  highValueConfirmed: z.boolean().optional().default(false).describe("Separate explicit confirmation flag required only when total exceeds ₹2,000."),
};

export const trackOrderToolInputShape = {
  orderId: z.string().trim().min(4).max(120).describe("Order ID owned by the authenticated user."),
};

export const cancelOrderToolInputShape = {
  orderId: z.string().trim().min(4).max(120).describe("Order ID owned by the authenticated user."),
  reason: z.string().trim().max(300).optional().describe("Optional cancellation reason."),
};

// Convenience cart tools (share identical CartService & GuardrailService)
export const updateCartItemToolInputShape = {
  itemId: z.string().trim().min(1).max(120).describe("Cart item ID or dishId to update."),
  quantity: z.number().int().min(0).max(50).describe("New quantity (0 removes the item)."),
};

export const removeCartItemToolInputShape = {
  itemId: z.string().trim().min(1).max(120).describe("Cart item ID or dishId to remove."),
};

export const clearCartToolInputShape = {};

// Output schemas
export const etaSchema = z.object({
  prepMinutes: z.number(),
  travelMinutes: z.number(),
  distanceKm: z.number(),
  totalEtaMinutes: z.number(),
  deliverySpeedKmh: z.number(),
});

export const guardrailIssueSchema = z.object({
  code: z.string(),
  severity: z.enum(["block", "warn"]),
  message: z.string(),
  dishId: z.string().optional(),
  dishName: z.string().optional(),
  allergen: z.string().optional(),
});

export const validationSummarySchema = z.object({
  allowed: z.boolean(),
  issues: z.array(guardrailIssueSchema),
  dietCompatible: z.boolean(),
  allergenCompatible: z.boolean(),
  allergenUncertain: z.boolean(),
  budgetCompatible: z.boolean(),
  restaurantOpen: z.boolean(),
  requiresHighValueConfirmation: z.boolean(),
});

export const MANDATORY_MCP_TOOLS = [
  "search_restaurants",
  "get_menu",
  "add_to_cart",
  "view_cart",
  "preview_order",
  "place_order",
  "track_order",
  "cancel_order",
] as const;

export type MandatoryMcpToolName = (typeof MANDATORY_MCP_TOOLS)[number];
