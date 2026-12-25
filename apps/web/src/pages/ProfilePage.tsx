import React, { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Check,
  Copy,
  Loader2,
  Plus,
  ShieldCheck,
  Sparkles,
  Terminal,
} from "lucide-react";
import { api, ApiClientError } from "../lib/api";
import { useAppStore } from "../lib/store";
import {
  ALLERGEN_OPTIONS,
  CITIES,
  type City,
  type Diet,
} from "../lib/types";
import { cn, formatDietLabel, formatINR } from "../lib/utils";

export default function ProfilePage() {
  const queryClient = useQueryClient();
  const { user, setUser, setCart } = useAppStore();

  const [name, setName] = useState(user?.name ?? "");
  const [phone, setPhone] = useState(user?.phone ?? "");
  const [address, setAddress] = useState(user?.address ?? "");
  const [city, setCity] = useState<City>(user?.city ?? "Bengaluru");
  const [diet, setDiet] = useState<Diet>(user?.diet ?? "veg");
  const [allergens, setAllergens] = useState<string[]>(user?.allergens ?? []);
  const [defaultBudget, setDefaultBudget] = useState(
    user?.defaultBudget ?? 500
  );
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const prefsQuery = useQuery({
    queryKey: ["preferences"],
    queryFn: api.getPreferences,
  });

  const toggleAllergen = (id: string) => {
    setAllergens((prev) =>
      prev.includes(id) ? prev.filter((a) => a !== id) : [...prev, id]
    );
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSaved(false);
    setError(null);
    try {
      const { user: updated } = await api.updateProfile({
        name,
        phone: phone || undefined,
        address,
        city,
        diet,
        allergens,
        defaultBudget: Number(defaultBudget) || 500,
      });
      setUser(updated);
      setSaved(true);
      queryClient.invalidateQueries({ queryKey: ["preferences"] });
      queryClient.invalidateQueries({ queryKey: ["restaurants-search"] });
      setTimeout(() => setSaved(false), 2500);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Save failed");
    } finally {
      setSaving(false);
    }
  };

  const mcpSnippet = JSON.stringify(
    {
      mcpServers: {
        "twiggy-genie": {
          url: "http://localhost:4001/mcp",
          headers: {
            Authorization: "Bearer <YOUR_JWT_FROM_POST_/api/eval/token>",
          },
        },
      },
    },
    null,
    2
  );

  return (
    <div className="mx-auto max-w-4xl px-5 py-8 sm:px-8">
      <h1 className="text-3xl font-bold tracking-tight text-ink">
        Profile & safety preferences
      </h1>
      <p className="mt-1 text-sm text-ink-muted">
        Changes take effect immediately across REST API, Genie chat, and active MCP sessions.
      </p>

      <div className="mt-8 grid gap-8 lg:grid-cols-12">
        <form
          onSubmit={handleSave}
          className="space-y-5 rounded-3xl border border-border bg-surface p-6 shadow-soft lg:col-span-7"
        >
          {error && (
            <div className="rounded-xl border border-danger-border bg-danger-soft px-4 py-2.5 text-sm text-danger">
              {error}
            </div>
          )}
          {saved && (
            <div className="flex items-center gap-2 rounded-xl border border-brand-border bg-brand-soft px-4 py-2.5 text-sm font-medium text-brand-ink">
              <Check className="h-4 w-4" />
              Profile updated & guardrails synced
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-ink-muted">
                Name
              </label>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full rounded-xl border border-border bg-canvas px-3.5 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-ink-muted">
                Phone
              </label>
              <input
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+91 98765 43210"
                className="w-full rounded-xl border border-border bg-canvas px-3.5 py-2 text-sm"
              />
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-ink-muted">
              Delivery address
            </label>
            <input
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="w-full rounded-xl border border-border bg-canvas px-3.5 py-2 text-sm"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-ink-muted">
                City
              </label>
              <select
                value={city}
                onChange={(e) => setCity(e.target.value as City)}
                className="w-full rounded-xl border border-border bg-canvas px-3.5 py-2 text-sm"
              >
                {CITIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-ink-muted">
                Default budget (₹)
              </label>
              <input
                type="number"
                value={defaultBudget}
                onChange={(e) => setDefaultBudget(Number(e.target.value))}
                className="w-full rounded-xl border border-border bg-canvas px-3.5 py-2 text-sm font-mono tabular-nums"
              />
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-ink-muted">
              Diet
            </label>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {(["veg", "jain", "eggetarian", "nonveg"] as Diet[]).map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setDiet(d)}
                  className={cn(
                    "rounded-xl border px-3 py-2 text-xs font-semibold transition-colors",
                    diet === d
                      ? "border-brand bg-brand-soft text-brand-ink"
                      : "border-border bg-canvas text-ink-muted hover:text-ink"
                  )}
                >
                  {formatDietLabel(d)}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-ink-muted">
              Restricted allergens
            </label>
            <div className="flex flex-wrap gap-2">
              {ALLERGEN_OPTIONS.map((a) => {
                const active = allergens.includes(a.id);
                return (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => toggleAllergen(a.id)}
                    className={cn(
                      "rounded-full border px-3 py-1.5 text-xs font-medium transition-colors",
                      active
                        ? "border-danger-border bg-danger-soft text-danger"
                        : "border-border bg-canvas text-ink-muted hover:text-ink"
                    )}
                  >
                    {active ? `Avoid ${a.label}` : a.label}
                  </button>
                );
              })}
            </div>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-xl bg-brand px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-brand-hover disabled:opacity-60"
          >
            {saving ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <ShieldCheck className="h-4 w-4" />
            )}
            Save preferences
          </button>
        </form>

        <div className="space-y-6 lg:col-span-5">
          {/* Preference Memory (Bonus G2) */}
          <div className="rounded-3xl border border-border bg-surface p-6 shadow-soft">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-brand" />
              <h2 className="font-bold text-ink">Your usuals</h2>
            </div>
            <p className="mt-1 text-xs text-ink-muted">
              Re-checked against your current diet, allergens, and open restaurants.
            </p>
            {prefsQuery.data?.usuals?.length ? (
              <div className="mt-4 space-y-2.5">
                {prefsQuery.data.usuals.map((u) => (
                  <div
                    key={`${u.restaurantId}-${u.dishId}`}
                    className="flex items-center justify-between gap-2 rounded-xl border border-border bg-canvas px-3.5 py-2.5"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-ink">
                        {u.dishName}
                      </p>
                      <p className="text-xs text-ink-subtle">
                        {u.restaurantName} · {u.orderCount}× ·{" "}
                        <span className="font-mono tabular-nums">
                          {formatINR(u.price)}
                        </span>
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        const cart = await api.addToCart({
                          dishId: u.dishId,
                          quantity: 1,
                        });
                        setCart(cart);
                      }}
                      className="rounded-lg bg-brand-soft p-2 text-brand-ink hover:bg-brand hover:text-white transition-colors"
                      title="Add to cart"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <p className="mt-4 rounded-xl bg-surface-soft px-3.5 py-3 text-xs text-ink-muted">
                {prefsQuery.data?.contextualHint ??
                  "Place your first order to unlock personalized reorder suggestions."}
              </p>
            )}
          </div>

          {/* MCP Client Config Snippet */}
          <div className="rounded-3xl border border-border bg-surface p-6 shadow-soft">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Terminal className="h-4 w-4 text-brand" />
                <h2 className="font-bold text-ink">External MCP config</h2>
              </div>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(mcpSnippet);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1800);
                }}
                className="inline-flex items-center gap-1 text-xs font-medium text-brand hover:underline"
              >
                {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? "Copied" : "Copy"}
              </button>
            </div>
            <p className="mt-1 text-xs text-ink-muted">
              For Claude Desktop, Cursor, or MCP Inspector. Never share or commit real bearer tokens.
            </p>
            <pre className="mt-3 overflow-x-auto rounded-xl bg-ink p-3.5 font-mono text-[11px] leading-relaxed text-canvas">
              {mcpSnippet}
            </pre>
          </div>
        </div>
      </div>
    </div>
  );
}
