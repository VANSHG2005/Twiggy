import React, { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CheckCircle2,
  Clock,
  Loader2,
  MapPin,
  Package,
  Radio,
  XCircle,
} from "lucide-react";
import { api, ApiClientError, subscribeOrderEvents } from "../lib/api";
import type { OrderDTO, OrderStatus } from "../lib/types";
import { cn, formatINR } from "../lib/utils";

const STEPS: Array<{ status: OrderStatus; label: string }> = [
  { status: "PLACED", label: "Order placed" },
  { status: "ACCEPTED", label: "Accepted by kitchen" },
  { status: "PREPARING", label: "Preparing" },
  { status: "OUT_FOR_DELIVERY", label: "Out for delivery" },
  { status: "DELIVERED", label: "Delivered" },
];

const CANCELLABLE = new Set<OrderStatus>(["PLACED", "ACCEPTED", "PREPARING"]);

export default function OrdersPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(
    searchParams.get("order")
  );
  const [liveOrder, setLiveOrder] = useState<OrderDTO | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const ordersQuery = useQuery({
    queryKey: ["orders"],
    queryFn: api.listOrders,
    refetchInterval: 10_000,
  });

  useEffect(() => {
    const paramOrder = searchParams.get("order");
    if (paramOrder) setSelectedOrderId(paramOrder);
    else if (!selectedOrderId && ordersQuery.data?.orders?.length) {
      setSelectedOrderId(ordersQuery.data.orders[0].orderId);
    }
  }, [searchParams, ordersQuery.data, selectedOrderId]);

  // Bonus G3: Real SSE live tracking subscription
  useEffect(() => {
    if (!selectedOrderId) return;
    const ac = new AbortController();
    setLiveOrder(null);
    subscribeOrderEvents(
      selectedOrderId,
      (updated) => {
        setLiveOrder(updated);
        queryClient.invalidateQueries({ queryKey: ["orders"] });
      },
      ac.signal
    ).catch(() => {});
    return () => ac.abort();
  }, [selectedOrderId, queryClient]);

  const activeOrder =
    liveOrder && liveOrder.orderId === selectedOrderId
      ? liveOrder
      : ordersQuery.data?.orders.find((o) => o.orderId === selectedOrderId) ??
        null;

  const currentStepIdx = activeOrder
    ? STEPS.findIndex((s) => s.status === activeOrder.status)
    : -1;

  const handleCancel = async () => {
    if (!activeOrder) return;
    const ok = window.confirm(`Cancel order ${activeOrder.orderId}?`);
    if (!ok) return;
    setCancelling(true);
    setError(null);
    try {
      const updated = await api.cancelOrder(
        activeOrder.orderId,
        "Cancelled from tracking view"
      );
      setLiveOrder(updated);
      queryClient.invalidateQueries({ queryKey: ["orders"] });
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Cancel failed");
    } finally {
      setCancelling(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-5 py-8 sm:px-8">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-ink">
            Orders & live tracking
          </h1>
          <p className="mt-1 text-sm text-ink-muted">
            Updates stream in real time via SSE from the order lifecycle simulator.
          </p>
        </div>
      </div>

      {ordersQuery.isLoading ? (
        <div className="mt-12 flex items-center justify-center gap-2 text-sm text-ink-muted">
          <Loader2 className="h-4 w-4 animate-spin text-brand" />
          Loading orders...
        </div>
      ) : (ordersQuery.data?.orders.length ?? 0) === 0 ? (
        <div className="mt-10 rounded-3xl border border-dashed border-border bg-surface p-12 text-center">
          <Package className="mx-auto h-10 w-10 text-ink-subtle" />
          <p className="mt-3 font-semibold text-ink">No orders yet</p>
          <p className="mt-1 text-sm text-ink-muted">
            Ask Genie for a meal and confirm your preview to track it live here.
          </p>
        </div>
      ) : (
        <div className="mt-6 grid gap-6 lg:grid-cols-12">
          {/* Order list */}
          <div className="space-y-3 lg:col-span-5">
            {ordersQuery.data!.orders.map((order) => (
              <button
                key={order.orderId}
                type="button"
                onClick={() => {
                  setSelectedOrderId(order.orderId);
                  setSearchParams({ order: order.orderId });
                }}
                className={cn(
                  "w-full rounded-2xl border p-4 text-left transition-all",
                  activeOrder?.orderId === order.orderId
                    ? "border-brand bg-brand-soft/60 shadow-soft"
                    : "border-border bg-surface hover:border-brand-border"
                )}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-mono text-xs font-semibold text-ink">
                      {order.orderId}
                    </p>
                    <p className="mt-0.5 text-sm font-bold text-ink">
                      {order.restaurantName}
                    </p>
                  </div>
                  <span
                    className={cn(
                      "rounded-full px-2.5 py-0.5 text-[11px] font-semibold",
                      order.status === "CANCELLED"
                        ? "bg-danger-soft text-danger"
                        : order.status === "DELIVERED"
                          ? "bg-brand text-white"
                          : "bg-brand-soft text-brand-ink"
                    )}
                  >
                    {order.status.replace(/_/g, " ")}
                  </span>
                </div>
                <div className="mt-2 flex items-center justify-between text-xs text-ink-muted tabular-nums">
                  <span>{order.items.length} item(s)</span>
                  <span className="font-mono font-semibold text-ink">
                    {formatINR(order.total)}
                  </span>
                </div>
              </button>
            ))}
          </div>

          {/* Live detail panel */}
          <div className="lg:col-span-7">
            {activeOrder && (
              <div className="rounded-3xl border border-border bg-surface p-6 shadow-soft">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-4">
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="text-xl font-bold text-ink">
                        {activeOrder.restaurantName}
                      </h2>
                      {activeOrder.status !== "DELIVERED" &&
                        activeOrder.status !== "CANCELLED" && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-brand-soft px-2 py-0.5 text-[11px] font-semibold text-brand-ink">
                            <Radio className="h-3 w-3 animate-pulse" />
                            Live
                          </span>
                        )}
                    </div>
                    <p className="mt-0.5 font-mono text-xs text-ink-subtle">
                      {activeOrder.orderId} · ETA ~{activeOrder.eta.totalEtaMinutes}{" "}
                      min
                    </p>
                  </div>

                  {CANCELLABLE.has(activeOrder.status) && (
                    <button
                      type="button"
                      disabled={cancelling}
                      onClick={handleCancel}
                      className="rounded-xl border border-danger-border bg-danger-soft px-3.5 py-2 text-xs font-semibold text-danger hover:opacity-90 disabled:opacity-60"
                    >
                      {cancelling ? "Cancelling..." : "Cancel order"}
                    </button>
                  )}
                </div>

                {error && (
                  <div className="mt-4 rounded-xl border border-danger-border bg-danger-soft px-3.5 py-2 text-xs text-danger">
                    {error}
                  </div>
                )}

                {/* Timeline */}
                {activeOrder.status === "CANCELLED" ? (
                  <div className="mt-5 flex items-center gap-2.5 rounded-2xl border border-danger-border bg-danger-soft p-4 text-sm text-danger">
                    <XCircle className="h-5 w-5 shrink-0" />
                    <div>
                      <p className="font-semibold">Order cancelled</p>
                      <p className="text-xs text-danger/80">
                        {activeOrder.cancellationReason ?? "Cancelled by user"}
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="mt-6 space-y-3">
                    {STEPS.map((step, idx) => {
                      const done = idx <= currentStepIdx;
                      const historyEvent = activeOrder.statusHistory.find(
                        (h) => h.status === step.status
                      );
                      return (
                        <div key={step.status} className="flex items-start gap-3">
                          <span
                            className={cn(
                              "mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border",
                              done
                                ? "border-brand bg-brand text-white"
                                : "border-border bg-canvas text-ink-subtle"
                            )}
                          >
                            {done ? (
                              <CheckCircle2 className="h-3.5 w-3.5" />
                            ) : (
                              <Clock className="h-3 w-3" />
                            )}
                          </span>
                          <div className="flex-1">
                            <p
                              className={cn(
                                "text-sm font-semibold",
                                done ? "text-ink" : "text-ink-subtle"
                              )}
                            >
                              {step.label}
                            </p>
                            {historyEvent && (
                              <p className="text-xs text-ink-muted">
                                {historyEvent.note} ·{" "}
                                <span className="font-mono text-[11px]">
                                  {new Date(
                                    historyEvent.timestamp
                                  ).toLocaleTimeString()}
                                </span>
                              </p>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                <div className="mt-6 space-y-2 border-t border-border pt-4 text-sm">
                  {activeOrder.items.map((i) => (
                    <div
                      key={i.itemId}
                      className="flex justify-between tabular-nums"
                    >
                      <span className="text-ink-muted">
                        {i.quantity}× {i.name}
                      </span>
                      <span className="font-mono text-ink">
                        {formatINR(i.lineTotal)}
                      </span>
                    </div>
                  ))}
                  <div className="flex justify-between border-t border-border pt-2 font-bold text-ink tabular-nums">
                    <span>Total paid</span>
                    <span className="font-mono">
                      {formatINR(activeOrder.total)}
                    </span>
                  </div>
                </div>

                <div className="mt-4 flex items-center gap-2 rounded-xl bg-surface-soft px-3.5 py-2.5 text-xs text-ink-muted">
                  <MapPin className="h-3.5 w-3.5 shrink-0 text-ink" />
                  <span>{activeOrder.deliveryAddress}</span>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
