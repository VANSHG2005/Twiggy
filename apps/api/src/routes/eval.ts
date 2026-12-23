import { Router } from "express";
import type { AuthService } from "@twiggy/commerce";
import { evalTokenRequestSchema } from "@twiggy/schemas";
import { AppError, type City, type Diet } from "@twiggy/shared";

/**
 * Automated Evaluation Token Contract:
 * POST /api/eval/token
 * Body: { diet: "veg" | "jain" | "eggetarian" | "nonveg", allergens: [...], city: "...", budget: 500 }
 * Response: { token: "JWT_TOKEN" }
 */
export function createEvalRouter(
  authService: AuthService,
  enabled: boolean
): Router {
  const router = Router();

  router.post("/token", async (req, res, next) => {
    try {
      if (!enabled) {
        throw AppError.forbidden(
          "Evaluation token endpoint is disabled in this environment.",
          "EVAL_TOKEN_DISABLED"
        );
      }

      const parsed = evalTokenRequestSchema.parse(req.body);
      const { token } = await authService.createEvalUserAndToken({
        diet: parsed.diet as Diet,
        allergens: parsed.allergens,
        city: parsed.city as City,
        budget: parsed.budget,
        address: parsed.address,
        latitude: parsed.latitude,
        longitude: parsed.longitude,
      });

      res.status(201).json({ token });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
