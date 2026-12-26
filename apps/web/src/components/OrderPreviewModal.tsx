import React, { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Loader2,
  MapPin,
  ShieldCheck,
  X,
} from "lucide-react";
import { api, ApiClientError } from "../lib/api";
import type { OrderDTO, OrderPreviewDTO } from "../lib/types";
import { formatINR } from "../lib/utils";

export default function OrderPreviewModal({
  preview,
  onClose,
  onUpdatedPreview,
  onOrderPlaced,
}: {
  preview: OrderPreviewDTO | null;
  onClose: () => void;
  onUpdatedPreview: (next: OrderPreviewDTO) => void;
  onOrderPlaced: (order: OrderDTO) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const needsHighValueStep =
    Boolean(preview?.requiresHighValueConfirmation) &&
    !preview?.highValueAcknowledged;

  const handleAcknowledgeHighValue = async () => {
    if (!preview) return;
    setBusy(true);
    setError(null);
    try {
      const updated = await api.acknowledgeHighValue(preview.confirmationId);
      onUpdatedPreview(updated);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : "Could not acknowledge high-value order"
      );
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmPlace = async () => {
    if (!preview) return;
    setBusy(true);
    setError(null);
    try {
      const order = await api.placeOrder(
        preview.confirmationId,
        preview.highValueAcknowledged
      );
      onOrderPlaced(order);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : "Order confirmation failed"
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <AnimatePresence>
      {preview && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/45 p-4 backdrop-blur-[2px]"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-3xl border border-border bg-surface p-6 shadow-lift"
          >
            <div className="flex items-start justify-between">
              <div>
                <h2 className="text-xl font-bold text-ink">
                  Confirm your order
                </h2>
                <p className="mt-0.5 text-sm text-ink-muted">
                  {preview.restaurant.name} · {preview.restaurant.city}
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="rounded-full p-1.5 text-ink-muted hover:bg-surface-soft"
                aria-label="Close preview"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {error && (
              <div className="mt-4 rounded-xl border border-danger-border bg-danger-soft px-3.5 py-2.5 text-xs font-medium text-danger">
                {error}
              </div>
            )}

            <div className="mt-5 divide-y divide-border rounded-2xl border border-border bg-canvas">
              {preview.items.map((item) => (
                <div
                  key={item.itemId}
                  className="flex items-center justify-between px-4 py-2.5 text-sm"
                >
                  <div>
                    <span className="font-semibold text-ink">
                      {item.quantity}× {item.name}
                    </span>
                    <span className="ml-2 font-mono text-[11px] text-ink-subtle">
                      {item.dishId}
                    </span>
                  </div>
                  <span className="font-mono tabular-nums text-ink">
                    {formatINR(item.lineTotal)}
                  </span>
                </div>
              ))}
            </div>

            <div className="mt-4 space-y-1.5 text-sm tabular-nums">
              <div className="flex justify-between text-ink-muted">
                <span>Subtotal</span>
                <span className="font-mono">{formatINR(preview.subtotal)}</span>
              </div>
              <div className="flex justify-between text-ink-muted">
                <span>Delivery fee</span>
                <span className="font-mono">{formatINR(preview.deliveryFee)}</span>
              </div>
              <div className="flex justify-between border-t border-border pt-2 text-base font-bold text-ink">
                <span>Total payable</span>
                <span className="font-mono">{formatINR(preview.total)}</span>
              </div>
            </div>

            <div className="mt-4 space-y-2 rounded-2xl bg-surface-soft p-3.5 text-xs text-ink-muted">
              <div className="flex items-start gap-2">
                <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ink" />
                <span>{preview.deliveryAddress}</span>
              </div>
              <div className="flex items-center gap-2">
                <Clock className="h-3.5 w-3.5 shrink-0 text-ink" />
                <span className="tabular-nums">
                  ETA ~{preview.etaMinutes} min (prep {preview.eta.prepMinutes}m +{" "}
                  {preview.eta.travelMinutes}m travel · {preview.eta.distanceKm} km)
                </span>
              </div>
              <div className="flex items-center gap-2 text-brand-ink">
                <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                <span>
                  Diet & allergen checks passed · Single-use ID:{" "}
                  <span className="font-mono">
                    {preview.confirmationId.slice(0, 12)}…
                  </span>
                </span>
              </div>
            </div>

            {needsHighValueStep && (
              <div className="mt-4 rounded-2xl border border-spice/30 bg-spice-soft p-3.5 text-xs text-spice">
                <div className="flex items-center gap-1.5 font-semibold">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  Order exceeds ₹{preview.highValueThresholdInr.toLocaleString("en-IN")}
                </div>
                <p className="mt-1 text-ink-muted">
                  A separate additional confirmation is required before this order can be placed.
                </p>
              </div>
            )}

            {preview.requiresHighValueConfirmation &&
              preview.highValueAcknowledged && (
                <div className="mt-4 flex items-center gap-2 rounded-2xl border border-brand-border bg-brand-soft px-3.5 py-2.5 text-xs font-medium text-brand-ink">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  High-value total acknowledged. Ready for final confirmation.
                </div>
              )}

            <div className="mt-5 flex flex-col gap-2 sm:flex-row">
              <button
                type="button"
                onClick={onClose}
                disabled={busy}
                className="flex-1 rounded-xl border border-border bg-canvas py-2.5 text-sm font-semibold text-ink hover:bg-surface-soft"
              >
                Cancel
              </button>
              {needsHighValueStep ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleAcknowledgeHighValue}
                  className="flex flex-[1.6] items-center justify-center gap-2 rounded-xl bg-spice py-2.5 text-sm font-semibold text-white hover:opacity-95 disabled:opacity-60"
                >
                  {busy && <Loader2 className="h-4 w-4 animate-spin" />}
                  Acknowledge ₹{preview.total.toLocaleString("en-IN")} total
                </button>
              ) : (
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleConfirmPlace}
                  className="flex flex-[1.6] items-center justify-center gap-2 rounded-xl bg-brand py-2.5 text-sm font-semibold text-white hover:bg-brand-hover disabled:opacity-60"
                >
                  {busy && <Loader2 className="h-4 w-4 animate-spin" />}
                  Confirm & place order
                </button>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
