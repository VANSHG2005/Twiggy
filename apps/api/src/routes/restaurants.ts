import { Router, type RequestHandler } from "express";
import type { CatalogService } from "@twiggy/commerce";
import {
  citySchema,
  restaurantIdSchema,
  searchRestaurantsQuerySchema,
} from "@twiggy/schemas";
import type { City, Diet } from "@twiggy/shared";

export function createRestaurantsRouter(
  catalogService: CatalogService,
  requireAuth: RequestHandler
): Router {
  const router = Router();

  // Public featured restaurants for the landing page
  router.get("/featured", async (req, res, next) => {
    try {
      const city = req.query.city
        ? (citySchema.parse(req.query.city) as City)
        : undefined;
      const limit = req.query.limit
        ? Math.min(24, Math.max(1, Number(req.query.limit) || 12))
        : 12;
      const restaurants = await catalogService.listFeaturedRestaurants(
        city,
        limit
      );
      res.json({ restaurants });
    } catch (err) {
      next(err);
    }
  });

  router.get("/search", requireAuth, async (req, res, next) => {
    try {
      const parsed = searchRestaurantsQuerySchema.parse(req.query);
      const response = await catalogService.searchRestaurants(req.user!, {
        ...parsed,
        city: parsed.city as City | undefined,
        diet: parsed.diet as Diet | undefined,
      });
      res.json(response);
    } catch (err) {
      next(err);
    }
  });

  router.get("/:restaurantId/menu", requireAuth, async (req, res, next) => {
    try {
      const restaurantId = restaurantIdSchema.parse(req.params.restaurantId);
      const menu = await catalogService.getMenu(req.user!, restaurantId);
      res.json(menu);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
