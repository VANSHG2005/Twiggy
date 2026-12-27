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
  RefreshCw,
  WifiOff,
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
const TERMINAL = new Set<OrderStatus>(["DELIVERED", "CANCELLED"]);

export default function OrdersPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(
    searchParams.get("order")
  );
  const [liveOrder, setLiveOrder] = useState<OrderDTO | null>(null);
  const [sseState, setSseState] = useState<
    "idle" | "connected" | "disconnected"
  >("idle");
  const [sseRetryTick, setSseRetryTick] = useState(0);
  const [cancelling, setCancelling] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const ordersQuery = useQuery({
    queryKey: ["orders"],
    queryFn: api.listOrders,
    refetchInterval: 15_000,
  });

  useEffect(() => {
    const paramOrder = searchParams.get("order");
    if (paramOrder) setSelectedOrderId(paramOrder);
    else if (!selectedOrderId && ordersQuery.data?.orders?.length) {
      setSelectedOrderId(ordersQuery.data.orders[0].orderId);
    }
  }, [searchParams, ordersQuery.data, selectedOrderId]);

  useEffect(() => {
    if (!selectedOrderId) return;
    const ac = new AbortController();
    setLiveOrder(null);
    setSseState("connected");
    subscribeOrderEvents(
      selectedOrderId,
      (updated) => {
        setSseState("connected");
        setLiveOrder(updated);
        queryClient.invalidateQueries({ queryKey: ["orders"] });
      },
      ac.signal
    )
      .then(() => {
        if (!ac.signal.aborted) setSseState("idle");
      })
      .catch(() => {
        if (!ac.signal.aborted) setSseState("disconnected");
      });
    return () => ac.abort();
  }, [selectedOrderId, sseRetryTick, queryClient]);

  const orders = ordersQuery.data?.orders ?? [];
  const activeOrders = orders.filter((o) => !TERMINAL.has(o.status));
  const pastOrders = orders.filter((o) => TERMINAL.has(o.status));

  const activeOrder =
    liveOrder && liveOrder.orderId === selectedOrderId
      ? liveOrder
      : orders.find((o) => o.orderId === selectedOrderId) ?? null;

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
      setError(err instanceof ApiClientError ? err.message : "Cancel failed.");
    } finally {
      setCancelling(false);
    }
  };

  const renderOrderCard = (order: OrderDTO) => (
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
        <div className="min-w-0">
          <p className="truncate text-sm font-bold text-ink">
            {order.restaurantName}
          </p>
          <p className="mt-0.5 font-mono text-[11px] text-ink-subtle">
            {order.orderId}
          </p>
        </div>
        <span
          className={cn(
            "shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold",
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
        <span>
          {order.items.length} item{order.items.length === 1 ? "" : "s"} ·{" "}
          {new Date(order.createdAt).toLocaleDateString()}
        </span>
        <span className="font-mono font-semibold text-ink">
          {formatINR(order.total)}
        </span>
      </div>
    </button>
  );

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-8 sm:py-8">
      <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-ink sm:text-3xl">
            Orders & tracking
          </h1>
          <p className="mt-1 text-sm text-ink-muted">
            Status updates stream live from the simulated fulfillment engine.
          </p>
        </div>
        <span className="inline-flex w-fit items-center gap-1.5 rounded-full border border-border bg-surface px-3 py-1 text-xs font-medium text-ink-muted">
          Simulated tracking
        </span>
      </div>

      {ordersQuery.isLoading ? (
        <div className="mt-12 flex items-center justify-center gap-2 text-sm text-ink-muted">
          <Loader2 className="h-4 w-4 animate-spin text-brand" />
          Loading orders...
        </div>
      ) : ordersQuery.isError ? (
        <div className="mt-8 rounded-2xl border border-danger-border bg-danger-soft p-8 text-center text-sm text-danger">
          <p className="font-semibold">Could not load your orders.</p>
          <button
            type="button"
            onClick={() => ordersQuery.refetch()}
            className="mt-3 rounded-xl bg-danger px-4 py-2 text-xs font-semibold text-white"
          >
            Retry
          </button>
        </div>
      ) : orders.length === 0 ? (
        <div className="mt-10 rounded-3xl border border-dashed border-border bg-surface p-12 text-center">
          <Package className="mx-auto h-10 w-10 text-ink-subtle" />
          <p className="mt-3 font-semibold text-ink">No orders yet</p>
          <p className="mt-1 text-sm text-ink-muted">
            Explore restaurants or ask Genie for a meal, then confirm your preview to track it live here.
          </p>
        </div>
      ) : (
        <div className="mt-6 grid gap-6 lg:grid-cols-12">
          {/* Active & past lists */}
          <div className="space-y-6 lg:col-span-5">
            {activeOrders.length > 0 && (
              <section aria-labelledby="active-orders-heading">
                <h2
                  id="active-orders-heading"
                  className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-ink-subtle"
                >
                  Active ({activeOrders.length})
                </h2>
                <div className="space-y-2.5">
                  {activeOrders.map(renderOrderCard)}
                </div>
              </section>
            )}

            {pastOrders.length > 0 && (
              <section aria-labelledby="past-orders-heading">
                <h2
                  id="past-orders-heading"
                  className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-ink-subtle"
                >
                  Past orders ({pastOrders.length})
                </h2>
                <div className="space-y-2.5">
                  {pastOrders.map(renderOrderCard)}
                </div>
              </section>
            )}
          </div>

          {/* Detail & live timeline */}
          <div className="lg:col-span-7">
            {activeOrder && (
              <div className="rounded-3xl border border-border bg-surface p-5 shadow-soft sm:p-6">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-xl font-bold text-ink">
                        {activeOrder.restaurantName}
                      </h2>
                      {!TERMINAL.has(activeOrder.status) && (
                        sseState === "disconnected" ? (
                          <button
                            type="button"
                            onClick={() => setSseRetryTick((n) => n + 1)}
                            className="inline-flex items-center gap-1 rounded-full bg-spice-soft px-2.5 py-0.5 text-[11px] font-semibold text-spice"
                          >
                            <WifiOff className="h-3 w-3" />
                            Retry live stream
                          </button>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-brand-soft px-2.5 py-0.5 text-[11px] font-semibold text-brand-ink">
                            <Radio className="h-3 w-3" />
                            Live updates
                          </span>
                        )
                      )}
                    </div>
                    <p className="mt-0.5 font-mono text-xs text-ink-subtle tabular-nums">
                      {activeOrder.orderId} · ETA ~
                      {activeOrder.eta.totalEtaMinutes} min
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => ordersQuery.refetch()}
                      aria-label="Refresh order status"
                      className="rounded-xl border border-border p-2 text-ink-muted hover:bg-surface-soft hover:text-ink"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                    </button>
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
                </div>

                {error && (
                  <div
                    role="alert"
                    className="mt-4 rounded-xl border border-danger-border bg-danger-soft px-3.5 py-2 text-xs text-danger"
                  >
                    {error}
                  </div>
                )}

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
                  <ol
                    aria-label="Order status timeline"
                    className="mt-6 space-y-3.5"
                  >
                    {STEPS.map((step, idx) => {
                      const done = idx <= currentStepIdx;
                      const current = idx === currentStepIdx;
                      const historyEvent = activeOrder.statusHistory.find(
                        (h) => h.status === step.status
                      );
                      return (
                        <li
                          key={step.status}
                          aria-current={current ? "step" : undefined}
                          className="flex items-start gap-3"
                        >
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
                                <span className="font-mono text-[11px] tabular-nums">
                                  {new Date(
                                    historyEvent.timestamp
                                  ).toLocaleTimeString()}
                                </span>
                              </p>
                            )}
                          </div>
                        </li>
                      );
                    })}
                  </ol>
                )}

                {/* Receipt breakdown */}
                <div className="mt-6 space-y-2 border-t border-border pt-4 text-sm tabular-nums">
                  <p className="text-xs font-semibold uppercase tracking-wider text-ink-subtle">
                    Receipt
                  </p>
                  {activeOrder.items.map((i) => (
                    <div key={i.itemId} className="flex justify-between gap-2">
                      <span className="text-ink-muted">
                        {i.quantity}× {i.name}
                      </span>
                      <span className="font-mono text-ink">
                        {formatINR(i.lineTotal)}
                      </span>
                    </div>
                  ))}
                  <div className="flex justify-between text-xs text-ink-muted pt-1">
                    <span>Subtotal</span>
                    <span className="font-mono">
                      {formatINR(activeOrder.subtotal)}
                    </span>
                  </div>
                  <div className="flex justify-between text-xs text-ink-muted">
                    <span>Delivery fee</span>
                    <span className="font-mono">
                      {formatINR(activeOrder.deliveryFee)}
                    </span>
                  </div>
                  <div className="flex justify-between border-t border-border pt-2 font-bold text-ink">
                    <span>Total</span>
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
