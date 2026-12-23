import { Router, type RequestHandler } from "express";
import type { PreferenceService } from "@twiggy/commerce";

export function createPreferencesRouter(
  preferenceService: PreferenceService,
  requireAuth: RequestHandler
): Router {
  const router = Router();
  router.use(requireAuth);

  router.get("/", async (req, res, next) => {
    try {
      const data = await preferenceService.getPersonalizedSuggestions(
        req.user!
      );
      res.json(data);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
