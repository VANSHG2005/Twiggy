import React, { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Copy, Loader2, Plus, Users } from "lucide-react";
import { api, ApiClientError } from "../lib/api";
import { useAppStore } from "../lib/store";
import type { GroupOrderDTO } from "../lib/types";
import { formatINR } from "../lib/utils";

export default function GroupsPage() {
  const queryClient = useQueryClient();
  const { user } = useAppStore();

  const [title, setTitle] = useState("Team lunch");
  const [restaurantId, setRestaurantId] = useState("R001");
  const [joinCode, setJoinCode] = useState("");
  const [activeGroup, setActiveGroup] = useState<GroupOrderDTO | null>(null);
  const [dishId, setDishId] = useState("D0001");
  const [qty, setQty] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const groupsQuery = useQuery({
    queryKey: ["groups"],
    queryFn: api.listGroups,
  });

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const { group } = await api.createGroup({ title, restaurantId });
      setActiveGroup(group);
      queryClient.invalidateQueries({ queryKey: ["groups"] });
      setNotice(`Group created! Share invite code ${group.inviteCode}`);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Failed to create group");
    } finally {
      setBusy(false);
    }
  };

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const { group } = await api.getGroup(joinCode);
      setActiveGroup(group);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Group not found");
    } finally {
      setBusy(false);
    }
  };

  const handleAddItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeGroup) return;
    setError(null);
    setBusy(true);
    try {
      const { group } = await api.addGroupItem(activeGroup.groupId, {
        dishId,
        quantity: Number(qty) || 1,
      });
      setActiveGroup(group);
      queryClient.invalidateQueries({ queryKey: ["groups"] });
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Could not add item");
    } finally {
      setBusy(false);
    }
  };

  const handlePlace = async () => {
    if (!activeGroup) return;
    setError(null);
    setBusy(true);
    try {
      const preview1 = await api.previewGroup(activeGroup.groupId, false);
      let finalConfId = preview1.confirmationId;

      if (preview1.requiresHighValueConfirmation) {
        const ack = window.confirm(
          `This group order totals ${formatINR(preview1.total)}, exceeding ₹${preview1.highValueThresholdInr.toLocaleString("en-IN")}. Acknowledge this high-value total?`
        );
        if (!ack) return;
        const preview2 = await api.previewGroup(activeGroup.groupId, true);
        finalConfId = preview2.confirmationId;
      }

      const confirmed = window.confirm(
        `Place group order "${activeGroup.title}" for ${formatINR(preview1.total)}? (ETA ~${preview1.etaMinutes} min)`
      );
      if (!confirmed) return;

      const { order } = await api.placeGroup(activeGroup.groupId, finalConfId);
      setNotice(`Group order placed! Tracking ID: ${order.orderId}`);
      const { group } = await api.getGroup(activeGroup.groupId);
      setActiveGroup(group);
      queryClient.invalidateQueries({ queryKey: ["groups"] });
      queryClient.invalidateQueries({ queryKey: ["orders"] });
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Placement failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-5xl px-5 py-8 sm:px-8">
      <h1 className="text-3xl font-bold tracking-tight text-ink">
        Group orders
      </h1>
      <p className="mt-1 text-sm text-ink-muted">
        Share a code with friends or teammates. Every item is checked against the contributor&apos;s diet and allergen rules; only the organizer confirms final checkout.
      </p>

      {error && (
        <div className="mt-4 rounded-xl border border-danger-border bg-danger-soft px-4 py-2.5 text-sm text-danger">
          {error}
        </div>
      )}
      {notice && (
        <div className="mt-4 rounded-xl border border-brand-border bg-brand-soft px-4 py-2.5 text-sm font-medium text-brand-ink">
          {notice}
        </div>
      )}

      <div className="mt-8 grid gap-6 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-5">
          <form
            onSubmit={handleCreate}
            className="space-y-3 rounded-2xl border border-border bg-surface p-5 shadow-soft"
          >
            <h2 className="font-bold text-ink">Start a group cart</h2>
            <input
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Group title"
              className="w-full rounded-xl border border-border bg-canvas px-3 py-2 text-sm"
            />
            <input
              required
              value={restaurantId}
              onChange={(e) => setRestaurantId(e.target.value.toUpperCase())}
              placeholder="Restaurant ID (e.g. R001)"
              className="w-full rounded-xl border border-border bg-canvas px-3 py-2 text-sm font-mono"
            />
            <button
              type="submit"
              disabled={busy}
              className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-brand py-2.5 text-sm font-semibold text-white hover:bg-brand-hover disabled:opacity-60"
            >
              <Plus className="h-4 w-4" />
              Create group order
            </button>
          </form>

          <form
            onSubmit={handleJoin}
            className="space-y-3 rounded-2xl border border-border bg-surface p-5 shadow-soft"
          >
            <h2 className="font-bold text-ink">Join with invite code</h2>
            <div className="flex gap-2">
              <input
                required
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                placeholder="e.g. A1B2C3"
                className="flex-1 rounded-xl border border-border bg-canvas px-3 py-2 text-sm font-mono uppercase"
              />
              <button
                type="submit"
                disabled={busy}
                className="rounded-xl border border-border bg-surface-soft px-4 py-2 text-sm font-semibold text-ink hover:bg-brand-soft hover:text-brand-ink"
              >
                Open
              </button>
            </div>
          </form>

          <div className="rounded-2xl border border-border bg-surface p-5">
            <h2 className="font-bold text-ink">Your groups</h2>
            <div className="mt-3 space-y-2">
              {(groupsQuery.data?.groups ?? []).map((g) => (
                <button
                  key={g.groupId}
                  type="button"
                  onClick={() => setActiveGroup(g)}
                  className="flex w-full items-center justify-between rounded-xl border border-border bg-canvas px-3.5 py-2.5 text-left hover:border-brand-border"
                >
                  <div>
                    <p className="text-sm font-semibold text-ink">{g.title}</p>
                    <p className="text-xs text-ink-subtle font-mono">
                      {g.inviteCode} · {g.restaurantName} · {g.status}
                    </p>
                  </div>
                  <span className="font-mono text-xs font-semibold tabular-nums text-ink">
                    {formatINR(g.total)}
                  </span>
                </button>
              ))}
              {groupsQuery.data?.groups?.length === 0 && (
                <p className="text-xs text-ink-subtle">No group orders yet.</p>
              )}
            </div>
          </div>
        </div>

        <div className="lg:col-span-7">
          {activeGroup ? (
            <div className="rounded-2xl border border-border bg-surface p-6 shadow-soft">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-4">
                <div>
                  <h2 className="text-xl font-bold text-ink">
                    {activeGroup.title}
                  </h2>
                  <p className="text-xs text-ink-muted">
                    {activeGroup.restaurantName} ({activeGroup.restaurantId}) ·{" "}
                    {activeGroup.participants.length} participant(s) · Status:{" "}
                    <span className="font-semibold text-ink">
                      {activeGroup.status}
                    </span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(activeGroup.inviteCode);
                    setCopiedCode(activeGroup.inviteCode);
                    setTimeout(() => setCopiedCode(null), 1800);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-full border border-brand-border bg-brand-soft px-3 py-1 font-mono text-xs font-semibold text-brand-ink"
                >
                  {copiedCode === activeGroup.inviteCode ? (
                    <Check className="h-3.5 w-3.5" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  Code: {activeGroup.inviteCode}
                </button>
              </div>

              {activeGroup.status === "OPEN" && (
                <form
                  onSubmit={handleAddItem}
                  className="mt-4 flex flex-wrap gap-2"
                >
                  <input
                    required
                    value={dishId}
                    onChange={(e) => setDishId(e.target.value.toUpperCase())}
                    placeholder="Dish ID (e.g. D0001)"
                    className="flex-1 rounded-xl border border-border bg-canvas px-3 py-2 text-sm font-mono"
                  />
                  <input
                    type="number"
                    min={1}
                    max={25}
                    value={qty}
                    onChange={(e) => setQty(Number(e.target.value))}
                    className="w-20 rounded-xl border border-border bg-canvas px-3 py-2 text-sm font-mono tabular-nums"
                  />
                  <button
                    type="submit"
                    disabled={busy}
                    className="rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-hover"
                  >
                    Add item
                  </button>
                </form>
              )}

              <div className="mt-5 divide-y divide-border rounded-xl border border-border bg-canvas">
                {activeGroup.items.length === 0 ? (
                  <p className="p-4 text-center text-xs text-ink-subtle">
                    No items added yet.
                  </p>
                ) : (
                  activeGroup.items.map((item) => (
                    <div
                      key={item.itemId}
                      className="flex items-center justify-between px-4 py-3 text-sm"
                    >
                      <div>
                        <p className="font-semibold text-ink">
                          {item.quantity}× {item.name}
                        </p>
                        <p className="text-xs text-ink-subtle">
                          Added by {item.contributorName} ·{" "}
                          <span className="font-mono">{item.dishId}</span>
                        </p>
                      </div>
                      <span className="font-mono tabular-nums font-medium text-ink">
                        {formatINR(item.lineTotal)}
                      </span>
                    </div>
                  ))
                )}
              </div>

              <div className="mt-4 flex items-center justify-between text-sm font-semibold tabular-nums">
                <span className="text-ink-muted">
                  Subtotal {formatINR(activeGroup.subtotal)} + Delivery{" "}
                  {formatINR(activeGroup.deliveryFee)}
                </span>
                <span className="font-mono text-lg text-ink">
                  {formatINR(activeGroup.total)}
                </span>
              </div>

              {activeGroup.status === "OPEN" &&
                activeGroup.organizerId === user?.id &&
                activeGroup.items.length > 0 && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handlePlace}
                    className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-brand py-3 text-sm font-semibold text-white hover:bg-brand-hover disabled:opacity-60"
                  >
                    {busy && <Loader2 className="h-4 w-4 animate-spin" />}
                    Confirm & place group order
                  </button>
                )}

              {activeGroup.placedOrderId && (
                <p className="mt-4 rounded-xl bg-brand-soft px-4 py-3 text-sm font-medium text-brand-ink">
                  Placed as order{" "}
                  <span className="font-mono font-bold">
                    {activeGroup.placedOrderId}
                  </span>
                </p>
              )}
            </div>
          ) : (
            <div className="flex h-full min-h-[260px] flex-col items-center justify-center rounded-2xl border border-dashed border-border bg-surface p-8 text-center">
              <Users className="h-8 w-8 text-ink-subtle" />
              <p className="mt-3 font-semibold text-ink">
                Select or create a group order
              </p>
              <p className="mt-1 text-sm text-ink-muted">
                Everyone contributes safe dishes from the same restaurant.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
