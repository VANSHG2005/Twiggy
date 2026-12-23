import { Router, type RequestHandler } from "express";
import type { GroupOrderService } from "@twiggy/commerce";
import {
  addGroupOrderItemSchema,
  createGroupOrderSchema,
} from "@twiggy/schemas";
import { z } from "zod";

export function createGroupsRouter(
  groupOrderService: GroupOrderService,
  requireAuth: RequestHandler
): Router {
  const router = Router();
  router.use(requireAuth);

  router.get("/", async (req, res, next) => {
    try {
      const groups = await groupOrderService.listMyGroups(req.user!);
      res.json({ groups });
    } catch (err) {
      next(err);
    }
  });

  router.post("/", async (req, res, next) => {
    try {
      const parsed = createGroupOrderSchema.parse(req.body);
      const group = await groupOrderService.createGroup(req.user!, parsed);
      res.status(201).json({ group });
    } catch (err) {
      next(err);
    }
  });

  router.get("/:codeOrId", async (req, res, next) => {
    try {
      const group = await groupOrderService.getGroupByCodeOrId(
        req.params.codeOrId
      );
      res.json({ group });
    } catch (err) {
      next(err);
    }
  });

  router.post("/:codeOrId/items", async (req, res, next) => {
    try {
      const parsed = addGroupOrderItemSchema.parse(req.body);
      const group = await groupOrderService.addItem(
        req.user!,
        req.params.codeOrId,
        parsed
      );
      res.status(201).json({ group });
    } catch (err) {
      next(err);
    }
  });

  router.post("/:codeOrId/place", async (req, res, next) => {
    try {
      const parsed = z
        .object({ highValueConfirmed: z.boolean().optional().default(false) })
        .parse(req.body ?? {});
      const order = await groupOrderService.placeGroupOrder(
        req.user!,
        req.params.codeOrId,
        parsed.highValueConfirmed
      );
      res.status(201).json({ order });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
