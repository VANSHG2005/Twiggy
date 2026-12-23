import { Router, type RequestHandler } from "express";
import type { AuthService } from "@twiggy/commerce";
import { loginSchema, signupSchema, updateProfileSchema } from "@twiggy/schemas";
import type { City, Diet } from "@twiggy/shared";

export function createAuthRouter(
  authService: AuthService,
  requireAuth: RequestHandler
): Router {
  const router = Router();

  router.post("/signup", async (req, res, next) => {
    try {
      const parsed = signupSchema.parse(req.body);
      const result = await authService.signup({
        ...parsed,
        city: parsed.city as City,
        diet: parsed.diet as Diet,
      });
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post("/login", async (req, res, next) => {
    try {
      const parsed = loginSchema.parse(req.body);
      const result = await authService.login(parsed);
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  router.get("/me", requireAuth, async (req, res, next) => {
    try {
      const user = await authService.getProfile(req.user!.id);
      res.json({ user });
    } catch (err) {
      next(err);
    }
  });

  router.put("/profile", requireAuth, async (req, res, next) => {
    try {
      const parsed = updateProfileSchema.parse(req.body);
      const user = await authService.updateProfile(req.user!.id, {
        ...parsed,
        city: parsed.city as City | undefined,
        diet: parsed.diet as Diet | undefined,
      });
      res.json({ user });
    } catch (err) {
      next(err);
    }
  });

  router.post("/logout", (_req, res) => {
    // Stateless JWT logout; client clears token.
    res.json({ ok: true, message: "Logged out successfully." });
  });

  return router;
}
