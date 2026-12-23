import { Router, type RequestHandler } from "express";
import type {
  OrderLifecycleSimulator,
  OrderService,
} from "@twiggy/commerce";
import {
  cancelOrderSchema,
  placeOrderSchema,
  previewOrderSchema,
} from "@twiggy/schemas";
import type { OrderDTO } from "@twiggy/shared";

export function createOrdersRouter(
  orderService: OrderService,
  orderSimulator: OrderLifecycleSimulator,
  requireAuth: RequestHandler
): Router {
  const router = Router();
  router.use(requireAuth);

  router.post("/preview", async (req, res, next) => {
    try {
      const parsed = previewOrderSchema.parse(req.body ?? {});
      const preview = await orderService.previewOrder(req.user!, parsed);
      res.json(preview);
    } catch (err) {
      next(err);
    }
  });

  router.post(
    "/preview/:confirmationId/acknowledge-high-value",
    async (req, res, next) => {
      try {
        const preview = await orderService.acknowledgeHighValue(
          req.user!,
          req.params.confirmationId
        );
        res.json(preview);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post("/", async (req, res, next) => {
    try {
      const parsed = placeOrderSchema.parse(req.body);
      const order = await orderService.placeOrder(req.user!, parsed);
      res.status(201).json(order);
    } catch (err) {
      next(err);
    }
  });

  router.get("/", async (req, res, next) => {
    try {
      const orders = await orderService.listOrders(req.user!);
      res.json({ orders });
    } catch (err) {
      next(err);
    }
  });

  router.get("/:orderId/track", async (req, res, next) => {
    try {
      const tracking = await orderService.trackOrder(
        req.user!,
        req.params.orderId
      );
      res.json(tracking);
    } catch (err) {
      next(err);
    }
  });

  // Bonus G3: Live order tracking over SSE (authenticated via Bearer header)
  router.get("/:orderId/events", async (req, res, next) => {
    try {
      const initial = await orderService.getOrder(
        req.user!,
        req.params.orderId
      );

      res.setHeader("Content-Type", "text/event-stream");
      res.setHeader("Cache-Control", "no-cache, no-transform");
      res.setHeader("Connection", "keep-alive");
      res.setHeader("X-Accel-Buffering", "no");
      res.flushHeaders?.();

      const send = (event: string, data: unknown) => {
        res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
      };

      send("status", initial);

      const channel = `order:${initial.orderId}`;
      const onUpdate = (updated: OrderDTO) => {
        send("status", updated);
        if (updated.status === "DELIVERED" || updated.status === "CANCELLED") {
          send("done", { orderId: updated.orderId, status: updated.status });
        }
      };

      orderSimulator.on(channel, onUpdate);
      const heartbeat = setInterval(() => {
        res.write(`: heartbeat\n\n`);
      }, 20000);

      req.on("close", () => {
        clearInterval(heartbeat);
        orderSimulator.off(channel, onUpdate);
      });
    } catch (err) {
      next(err);
    }
  });

  router.get("/:orderId", async (req, res, next) => {
    try {
      const order = await orderService.getOrder(req.user!, req.params.orderId);
      res.json(order);
    } catch (err) {
      next(err);
    }
  });

  router.post("/:orderId/cancel", async (req, res, next) => {
    try {
      const parsed = cancelOrderSchema.parse(req.body ?? {});
      const order = await orderService.cancelOrder(
        req.user!,
        req.params.orderId,
        parsed.reason
      );
      res.json(order);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
