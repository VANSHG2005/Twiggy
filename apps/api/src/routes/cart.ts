import { Router, type RequestHandler } from "express";
import type { CartService } from "@twiggy/commerce";
import { addCartItemSchema, updateCartItemSchema } from "@twiggy/schemas";

export function createCartRouter(
  cartService: CartService,
  requireAuth: RequestHandler
): Router {
  const router = Router();
  router.use(requireAuth);

  router.get("/", async (req, res, next) => {
    try {
      const cart = await cartService.getCart(req.user!);
      res.json(cart);
    } catch (err) {
      next(err);
    }
  });

  router.post("/items", async (req, res, next) => {
    try {
      const parsed = addCartItemSchema.parse(req.body);
      const cart = await cartService.addItem(req.user!, parsed);
      res.status(201).json(cart);
    } catch (err) {
      next(err);
    }
  });

  router.put("/items/:itemId", async (req, res, next) => {
    try {
      const parsed = updateCartItemSchema.parse(req.body);
      const cart = await cartService.updateItem(
        req.user!,
        req.params.itemId,
        parsed.quantity
      );
      res.json(cart);
    } catch (err) {
      next(err);
    }
  });

  router.delete("/items/:itemId", async (req, res, next) => {
    try {
      const cart = await cartService.removeItem(req.user!, req.params.itemId);
      res.json(cart);
    } catch (err) {
      next(err);
    }
  });

  router.delete("/", async (req, res, next) => {
    try {
      const cart = await cartService.clearCart(req.user!);
      res.json(cart);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
