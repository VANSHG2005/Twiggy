import { z } from "zod";
import { CITIES, DIETS } from "@twiggy/shared";

export const citySchema = z.enum(CITIES as unknown as [string, ...string[]]);
export const dietSchema = z.enum(DIETS as unknown as [string, ...string[]]);

export const allergenArraySchema = z
  .array(z.string().trim().min(1).max(60))
  .max(30)
  .default([]);

export const signupSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().email().max(180).toLowerCase(),
  password: z.string().min(8).max(128),
  phone: z.string().trim().min(6).max(20).optional(),
  address: z.string().trim().min(5).max(300).optional(),
  city: citySchema.default("Bengaluru"),
  latitude: z.number().min(-90).max(90).optional(),
  longitude: z.number().min(-180).max(180).optional(),
  diet: dietSchema.default("veg"),
  allergens: allergenArraySchema,
  defaultBudget: z.number().positive().max(100000).default(500),
});

export const loginSchema = z.object({
  email: z.string().trim().email().toLowerCase(),
  password: z.string().min(1).max(128),
});

export const updateProfileSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  phone: z.string().trim().min(6).max(20).optional(),
  address: z.string().trim().min(5).max(300).optional(),
  city: citySchema.optional(),
  latitude: z.number().min(-90).max(90).optional(),
  longitude: z.number().min(-180).max(180).optional(),
  diet: dietSchema.optional(),
  allergens: z.array(z.string().trim().min(1).max(60)).max(30).optional(),
  defaultBudget: z.number().positive().max(100000).optional(),
});

/**
 * Exact automated evaluation contract:
 * POST /api/eval/token
 * { "diet": "veg" | "jain" | "eggetarian" | "nonveg", "allergens": [...], "city": "...", "budget": 500 }
 */
export const evalTokenRequestSchema = z.object({
  diet: dietSchema,
  allergens: allergenArraySchema,
  city: citySchema,
  budget: z.number().positive().max(100000).default(500),
  address: z.string().trim().min(5).max(300).optional(),
  latitude: z.number().min(-90).max(90).optional(),
  longitude: z.number().min(-180).max(180).optional(),
});

export type SignupInput = z.infer<typeof signupSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
export type EvalTokenRequestInput = z.infer<typeof evalTokenRequestSchema>;
