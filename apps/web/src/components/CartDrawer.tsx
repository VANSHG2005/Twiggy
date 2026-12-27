import React, { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertTriangle,
  Clock,
  Loader2,
  Minus,
  Plus,
  ShoppingBag,
  Trash2,
  X,
} from "lucide-react";
import { api, ApiClientError } from "../lib/api";
import { useAppStore } from "../lib/store";
import { formatINR } from "../lib/utils";

export default function CartDrawer() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const {
    user,
    cart,
    cartDrawerOpen,
    setCart,
    setCartDrawerOpen,
    setActivePreview,
    announce,
  } = useAppStore();

  const [busyItemId, setBusyItemId] = useState<string | null>(null);
  const [previewBusy, setPreviewBusy] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  // Escape-to-close + focus entry + focus restoration for accessibility
  useEffect(() => {
    if (!cartDrawerOpen) return;
    previousFocusRef.current = document.activeElement as HTMLElement | null;
    setError(null);
    const t = setTimeout(() => closeBtnRef.current?.focus(), 40);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setCartDrawerOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      clearTimeout(t);
      window.removeEventListener("keydown", onKeyDown);
      previousFocusRef.current?.focus?.();
    };
  }, [cartDrawerOpen, setCartDrawerOpen]);

  const handleUpdateQty = async (
    itemId: string,
    name: string,
    nextQty: number
  ) => {
    setError(null);
    setBusyItemId(itemId);
    try {
      const updated = await api.updateCartItem(itemId, nextQty);
      setCart(updated);
      setActivePreview(null);
      queryClient.invalidateQueries({ queryKey: ["cart"] });
      announce(
        nextQty === 0
          ? `Removed ${name} from cart.`
          : `Updated ${name} quantity to ${nextQty}. Cart total ${formatINR(updated.total)}.`
      );
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Could not update cart item.");
    } finally {
      setBusyItemId(null);
    }
  };

  const handleClear = async () => {
    setError(null);
    setClearing(true);
    try {
      const updated = await api.clearCart();
      setCart(updated);
      setActivePreview(null);
      queryClient.invalidateQueries({ queryKey: ["cart"] });
      announce("Cart cleared.");
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Could not clear cart.");
    } finally {
      setClearing(false);
    }
  };

  const handleCheckoutPreview = async () => {
    setError(null);
    setPreviewBusy(true);
    try {
      const preview = await api.previewOrder({});
      setActivePreview(preview);
      setCartDrawerOpen(false);
      announce(`Order preview ready. Total ${formatINR(preview.total)}.`);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : "Could not create order preview."
      );
    } finally {
      setPreviewBusy(false);
    }
  };

  return (
    <AnimatePresence>
      {cartDrawerOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex justify-end bg-ink/40 backdrop-blur-[2px]"
          onClick={() => setCartDrawerOpen(false)}
        >
          <motion.aside
            role="dialog"
            aria-modal="true"
            aria-label="Shopping cart"
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="flex h-full w-full max-w-md flex-col bg-surface shadow-lift"
          >
            <div className="flex items-center justify-between border-b border-border px-5 py-4">
              <div className="flex items-center gap-2">
                <ShoppingBag className="h-4 w-4 text-brand" />
                <h2 className="text-base font-bold text-ink">
                  Your cart{" "}
                  <span className="font-mono text-xs font-medium text-ink-subtle tabular-nums">
                    ({cart?.itemCount ?? 0})
                  </span>
                </h2>
              </div>
              <div className="flex items-center gap-2">
                {cart && cart.items.length > 0 && (
                  <button
                    type="button"
                    disabled={clearing}
                    onClick={handleClear}
                    className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-ink-subtle hover:bg-danger-soft hover:text-danger transition-colors"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Clear
                  </button>
                )}
                <button
                  ref={closeBtnRef}
                  type="button"
                  onClick={() => setCartDrawerOpen(false)}
                  aria-label="Close cart"
                  className="rounded-full p-1.5 text-ink-muted hover:bg-surface-soft hover:text-ink"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto px-5 py-4">
              {error && (
                <div
                  role="alert"
                  className="mb-3 rounded-xl border border-danger-border bg-danger-soft px-3.5 py-2.5 text-xs font-medium text-danger"
                >
                  {error}
                </div>
              )}

              {!user ? (
                <div className="py-16 text-center">
                  <ShoppingBag className="mx-auto h-9 w-9 text-ink-subtle/60" />
                  <p className="mt-3 text-sm font-semibold text-ink">
                    Sign in to view your cart
                  </p>
                  <p className="mt-1 text-xs text-ink-muted">
                    Carts are protected and checked against your diet and allergen settings.
                  </p>
                  <Link
                    to="/auth"
                    onClick={() => setCartDrawerOpen(false)}
                    className="mt-5 inline-flex items-center justify-center rounded-xl bg-brand px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-hover"
                  >
                    Log in or start session
                  </Link>
                </div>
              ) : !cart || cart.items.length === 0 ? (
                <div className="py-16 text-center">
                  <ShoppingBag className="mx-auto h-9 w-9 text-ink-subtle/60" />
                  <p className="mt-3 text-sm font-semibold text-ink">
                    Your cart is empty
                  </p>
                  <p className="mt-1 text-xs text-ink-muted">
                    Browse kitchens or ask Genie for a safe pick in {user.city}.
                  </p>
                  <div className="mt-5 flex justify-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => {
                        setCartDrawerOpen(false);
                        navigate("/explore");
                      }}
                      className="rounded-xl bg-brand px-4 py-2 text-xs font-semibold text-white hover:bg-brand-hover"
                    >
                      Explore restaurants
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setCartDrawerOpen(false);
                        navigate("/genie");
                      }}
                      className="rounded-xl border border-border bg-canvas px-4 py-2 text-xs font-semibold text-ink hover:bg-surface-soft"
                    >
                      Ask Genie
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  {cart.restaurant && (
                    <div className="rounded-2xl bg-surface-soft px-4 py-3">
                      <p className="text-sm font-bold text-ink">
                        {cart.restaurant.name}
                      </p>
                      <p className="text-xs text-ink-muted">
                        {cart.restaurant.cuisine} · {cart.restaurant.city}
                      </p>
                      {!cart.restaurant.is_open && (
                        <p className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-danger-soft px-2 py-0.5 text-[11px] font-semibold text-danger">
                          <AlertTriangle className="h-3 w-3" />
                          Currently closed — checkout unavailable
                        </p>
                      )}
                    </div>
                  )}

                  <ul className="divide-y divide-border" aria-label="Cart items">
                    {cart.items.map((item) => (
                      <li
                        key={item.itemId}
                        className="flex items-start justify-between gap-3 py-3.5"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-ink">
                            {item.name}
                          </p>
                          <p className="mt-0.5 font-mono text-xs tabular-nums text-ink-subtle">
                            {formatINR(item.unitPrice)} each
                          </p>
                          {item.allergensUncertain && (
                            <p className="mt-1 text-[11px] font-medium text-spice">
                              Allergen data incomplete — verify with restaurant
                            </p>
                          )}
                        </div>
                        <div className="flex shrink-0 flex-col items-end gap-1.5">
                          <div className="inline-flex items-center rounded-lg border border-border bg-canvas">
                            <button
                              type="button"
                              disabled={busyItemId === item.itemId}
                              onClick={() =>
                                handleUpdateQty(
                                  item.itemId,
                                  item.name,
                                  item.quantity - 1
                                )
                              }
                              aria-label={`Decrease quantity of ${item.name}`}
                              className="p-1.5 text-ink-muted hover:text-ink disabled:opacity-40"
                            >
                              <Minus className="h-3 w-3" />
                            </button>
                            <span className="w-7 text-center font-mono text-xs font-semibold tabular-nums">
                              {busyItemId === item.itemId ? "…" : item.quantity}
                            </span>
                            <button
                              type="button"
                              disabled={busyItemId === item.itemId}
                              onClick={() =>
                                handleUpdateQty(
                                  item.itemId,
                                  item.name,
                                  item.quantity + 1
                                )
                              }
                              aria-label={`Increase quantity of ${item.name}`}
                              className="p-1.5 text-ink-muted hover:text-ink disabled:opacity-40"
                            >
                              <Plus className="h-3 w-3" />
                            </button>
                          </div>
                          <span className="font-mono text-xs font-semibold tabular-nums text-ink">
                            {formatINR(item.lineTotal)}
                          </span>
                        </div>
                      </li>
                    ))}
                  </ul>

                  {cart.eta && (
                    <div className="flex items-center gap-1.5 text-xs text-ink-muted tabular-nums">
                      <Clock className="h-3.5 w-3.5 text-brand" />
                      Estimated delivery: ~{cart.eta.totalEtaMinutes} min (
                      {cart.eta.distanceKm} km, simulated speed)
                    </div>
                  )}

                  {cart.validation.requiresHighValueConfirmation && (
                    <div className="rounded-xl border border-spice/30 bg-spice-soft px-3.5 py-2.5 text-xs text-spice">
                      Total exceeds ₹2,000 — an extra explicit confirmation step
                      will be required before placing this order.
                    </div>
                  )}
                </div>
              )}
            </div>

            {user && cart && cart.items.length > 0 && (
              <div className="border-t border-border bg-canvas px-5 py-4 pb-safe">
                <div className="space-y-1.5 text-xs tabular-nums">
                  <div className="flex justify-between text-ink-muted">
                    <span>Subtotal</span>
                    <span className="font-mono">{formatINR(cart.subtotal)}</span>
                  </div>
                  <div className="flex justify-between text-ink-muted">
                    <span>Delivery fee</span>
                    <span className="font-mono">{formatINR(cart.deliveryFee)}</span>
                  </div>
                  <div className="flex justify-between border-t border-border pt-2 text-sm font-bold text-ink">
                    <span>Total payable</span>
                    <span className="font-mono">{formatINR(cart.total)}</span>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={previewBusy || !cart.validation.restaurantOpen}
                  onClick={handleCheckoutPreview}
                  className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-brand py-3 text-sm font-semibold text-white transition-colors hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {previewBusy && <Loader2 className="h-4 w-4 animate-spin" />}
                  Review & checkout
                </button>
              </div>
            )}
          </motion.aside>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
