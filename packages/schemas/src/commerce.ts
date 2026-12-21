import { z } from "zod";
import { SPICE_LEVEL_MAX, SPICE_LEVEL_MIN } from "@twiggy/shared";
import { citySchema, dietSchema } from "./auth.js";

const booleanQueryParam = z
  .union([z.boolean(), z.enum(["true", "false", "1", "0"])])
  .transform((v) => v === true || v === "true" || v === "1");

const numberQueryParam = z.preprocess((v) => {
  if (v === "" || v === undefined || v === null) return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? n : v;
}, z.number().optional());

const allergensQueryParam = z.preprocess((v) => {
  if (v === undefined || v === null || v === "") return undefined;
  if (Array.isArray(v)) return v.map(String);
  return String(v)
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}, z.array(z.string().min(1).max(60)).optional());

export const restaurantIdSchema = z
  .string()
  .trim()
  .regex(/^R\d{3,}$/i, "Restaurant ID must match format R001");

export const dishIdSchema = z
  .string()
  .trim()
  .regex(/^D\d{4,}$/i, "Dish ID must match format D0001");

export const searchRestaurantsQuerySchema = z.object({
  city: citySchema.optional(),
  query: z.string().trim().max(200).optional(),
  cuisine: z.string().trim().max(80).optional(),
  veg: booleanQueryParam.optional(),
  diet: dietSchema.optional(),
  allergens: allergensQueryParam,
  minRating: numberQueryParam.pipe(z.number().min(0).max(5).optional()),
  maxPrice: numberQueryParam.pipe(z.number().positive().max(50000).optional()),
  maxBudget: numberQueryParam.pipe(z.number().positive().max(50000).optional()),
  maxEtaMinutes: numberQueryParam.pipe(
    z.number().positive().max(300).optional()
  ),
  minSpiceLevel: numberQueryParam.pipe(
    z.number().min(SPICE_LEVEL_MIN).max(SPICE_LEVEL_MAX).optional()
  ),
  maxSpiceLevel: numberQueryParam.pipe(
    z.number().min(SPICE_LEVEL_MIN).max(SPICE_LEVEL_MAX).optional()
  ),
  openOnly: booleanQueryParam.optional().default(true),
  page: numberQueryParam.pipe(z.number().int().min(1).default(1)),
  limit: numberQueryParam.pipe(z.number().int().min(1).max(50).default(15)),
  sortBy: z
    .enum(["rating", "eta", "price_asc", "price_desc", "distance", "relevance"])
    .optional()
    .default("relevance"),
});

export const addCartItemSchema = z.object({
  dishId: dishIdSchema,
  quantity: z.number().int().min(1).max(50).default(1),
  replaceCart: z.boolean().optional().default(false),
  setQuantity: z.boolean().optional().default(false),
});

export const updateCartItemSchema = z.object({
  quantity: z.number().int().min(0).max(50),
});

export const previewOrderSchema = z.object({
  deliveryAddress: z.string().trim().min(5).max(300).optional(),
  acknowledgeHighValue: z.boolean().optional().default(false),
});

export const placeOrderSchema = z.object({
  confirmationId: z.string().trim().min(6).max(120),
  highValueConfirmed: z.boolean().optional().default(false),
});

export const cancelOrderSchema = z.object({
  reason: z.string().trim().max(300).optional(),
});

export const genieChatRequestSchema = z.object({
  conversationId: z.string().trim().min(1).max(120).optional(),
  message: z.string().trim().min(1).max(2000),
});

export const createGroupOrderSchema = z.object({
  title: z.string().trim().min(2).max(120),
  restaurantId: restaurantIdSchema,
  deliveryAddress: z.string().trim().min(5).max(300).optional(),
});

export const addGroupOrderItemSchema = z.object({
  dishId: dishIdSchema,
  quantity: z.number().int().min(1).max(25).default(1),
});

export type SearchRestaurantsQuery = z.infer<
  typeof searchRestaurantsQuerySchema
>;
export type AddCartItemInput = z.infer<typeof addCartItemSchema>;
export type UpdateCartItemInput = z.infer<typeof updateCartItemSchema>;
export type PreviewOrderInput = z.infer<typeof previewOrderSchema>;
export type PlaceOrderInput = z.infer<typeof placeOrderSchema>;
export type CancelOrderInput = z.infer<typeof cancelOrderSchema>;
export type GenieChatRequest = z.infer<typeof genieChatRequestSchema>;
