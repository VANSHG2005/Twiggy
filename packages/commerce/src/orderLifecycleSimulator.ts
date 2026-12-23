import { EventEmitter } from "node:events";
import { OrderModel, type IOrder } from "@twiggy/database";
import {
  ORDER_STATUS_TRANSITIONS,
  type OrderDTO,
  type OrderStatus,
} from "@twiggy/shared";
import { toOrderDTO } from "./orderService.js";

const NEXT_SIMULATED_STATUS: Partial<Record<OrderStatus, OrderStatus>> = {
  PLACED: "ACCEPTED",
  ACCEPTED: "PREPARING",
  PREPARING: "OUT_FOR_DELIVERY",
  OUT_FOR_DELIVERY: "DELIVERED",
};

const STATUS_NOTES: Record<OrderStatus, string> = {
  PLACED: "Order received by Twiggy.",
  ACCEPTED: "Restaurant accepted your order and confirmed preparation.",
  PREPARING: "Kitchen is freshly preparing your dishes.",
  OUT_FOR_DELIVERY: "Delivery partner picked up your order and is on the way.",
  DELIVERED: "Order delivered. Enjoy your meal!",
  CANCELLED: "Order cancelled.",
};

export class OrderLifecycleSimulator extends EventEmitter {
  private readonly intervalMs: number;
  private timer: NodeJS.Timeout | null = null;
  private ticking = false;

  constructor(intervalMs = 15000) {
    super();
    this.intervalMs = Math.max(250, intervalMs);
  }

  public start(): void {
    if (this.timer) return;
    this.timer = setInterval(() => {
      void this.tick();
    }, this.intervalMs);
    this.timer.unref?.();
  }

  public stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  public broadcast(order: OrderDTO): void {
    this.emit(`order:${order.orderId}`, order);
    this.emit(`user:${order.userId}`, order);
  }

  /**
   * Advances eligible non-terminal orders by one valid transition.
   * Conditional MongoDB update prevents resurrecting cancelled orders or
   * performing invalid transitions under concurrency.
   */
  public async tick(now: Date = new Date()): Promise<number> {
    if (this.ticking) return 0;
    this.ticking = true;
    let transitioned = 0;

    try {
      const cutoff = new Date(now.getTime() - this.intervalMs);
      const candidates = await OrderModel.find({
        status: { $in: Object.keys(NEXT_SIMULATED_STATUS) },
        lastTransitionAt: { $lte: cutoff },
      })
        .limit(50)
        .lean<IOrder[]>();

      for (const order of candidates) {
        const nextStatus = NEXT_SIMULATED_STATUS[order.status];
        if (!nextStatus) continue;
        if (!ORDER_STATUS_TRANSITIONS[order.status].includes(nextStatus)) {
          continue;
        }

        const updated = await OrderModel.findOneAndUpdate(
          { orderId: order.orderId, status: order.status },
          {
            $set: {
              status: nextStatus,
              lastTransitionAt: now,
            },
            $push: {
              statusHistory: {
                status: nextStatus,
                timestamp: now,
                note: STATUS_NOTES[nextStatus],
              },
            },
          },
          { new: true }
        );

        if (updated) {
          transitioned += 1;
          this.broadcast(toOrderDTO(updated));
        }
      }
    } finally {
      this.ticking = false;
    }

    return transitioned;
  }

  public async advanceOrderNow(orderId: string): Promise<OrderDTO | null> {
    const order = await OrderModel.findOne({ orderId });
    if (!order) return null;
    const nextStatus = NEXT_SIMULATED_STATUS[order.status];
    if (!nextStatus) return toOrderDTO(order);
    const now = new Date();
    const updated = await OrderModel.findOneAndUpdate(
      { orderId, status: order.status },
      {
        $set: { status: nextStatus, lastTransitionAt: now },
        $push: {
          statusHistory: {
            status: nextStatus,
            timestamp: now,
            note: STATUS_NOTES[nextStatus],
          },
        },
      },
      { new: true }
    );
    if (!updated) return null;
    const dto = toOrderDTO(updated);
    this.broadcast(dto);
    return dto;
  }
}
