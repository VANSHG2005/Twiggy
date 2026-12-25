import React, { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertTriangle,
  Clock,
  Loader2,
  MapPin,
  Plus,
  Search,
  ShieldAlert,
  Star,
  X,
} from "lucide-react";
import { DietDot, SpiceIndicator } from "../components/DietBadge";
import { api, ApiClientError } from "../lib/api";
import { useAppStore } from "../lib/store";
import { CITIES, CUISINES, type City } from "../lib/types";
import { cn, formatDietLabel, formatINR } from "../lib/utils";

export default function ExplorePage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const { user, setCart } = useAppStore();

  const [city, setCity] = useState<City>(user?.city ?? "Bengaluru");
  const [cuisine, setCuisine] = useState<string>("");
  const [searchQuery, setSearchQuery] = useState("");
  const [maxBudget, setMaxBudget] = useState<string>("");
  const [maxEta, setMaxEta] = useState<string>("");
  const [minSpice, setMinSpice] = useState<string>("");
  const [openOnly, setOpenOnly] = useState(true);
  const [selectedRestId, setSelectedRestId] = useState<string | null>(
    searchParams.get("restaurant")
  );
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [addingDishId, setAddingDishId] = useState<string | null>(null);

  useEffect(() => {
    const r = searchParams.get("restaurant");
    if (r) setSelectedRestId(r);
  }, [searchParams]);

  const { data, isLoading } = useQuery({
    queryKey: [
      "restaurants-search",
      city,
      cuisine,
      searchQuery,
      maxBudget,
      maxEta,
      minSpice,
      openOnly,
    ],
    queryFn: () =>
      api.searchRestaurants({
        city,
        cuisine: cuisine || undefined,
        query: searchQuery || undefined,
        maxBudget: maxBudget ? Number(maxBudget) : undefined,
        maxEtaMinutes: maxEta ? Number(maxEta) : undefined,
        minSpiceLevel: minSpice !== "" ? Number(minSpice) : undefined,
        openOnly,
        limit: 20,
      }),
  });

  const menuQuery = useQuery({
    queryKey: ["restaurant-menu", selectedRestId],
    queryFn: () => api.getMenu(selectedRestId!),
    enabled: Boolean(selectedRestId),
  });

  const handleAddDish = async (dishId: string, dishName: string) => {
    setActionError(null);
    setActionNotice(null);
    setAddingDishId(dishId);
    try {
      const cart = await api.addToCart({ dishId, quantity: 1 });
      setCart(cart);
      queryClient.invalidateQueries({ queryKey: ["cart"] });
      setActionNotice(`Added ${dishName} to your cart`);
      setTimeout(() => setActionNotice(null), 2500);
    } catch (err) {
      if (err instanceof ApiClientError && err.code === "CROSS_RESTAURANT_CART") {
        const confirmReplace = window.confirm(
          `${err.message}\n\nReplace your current cart with this dish?`
        );
        if (confirmReplace) {
          const cart = await api.addToCart({
            dishId,
            quantity: 1,
            replaceCart: true,
          });
          setCart(cart);
          queryClient.invalidateQueries({ queryKey: ["cart"] });
          setActionNotice(`Replaced cart with ${dishName}`);
        }
      } else {
        setActionError(
          err instanceof ApiClientError ? err.message : "Could not add dish"
        );
      }
    } finally {
      setAddingDishId(null);
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-5 py-8 sm:px-8">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-ink">
            Explore restaurants
          </h1>
          <p className="mt-1 text-sm text-ink-muted">
            Automatically filtered for your{" "}
            <span className="font-semibold text-ink">
              {formatDietLabel(user?.diet ?? "veg")}
            </span>{" "}
            profile
            {user?.allergens?.length
              ? ` · excluding ${user.allergens.join(", ")}`
              : ""}
            .
          </p>
        </div>
        {data && (
          <div className="text-xs font-medium text-ink-subtle tabular-nums">
            {data.totalRestaurants} restaurant(s) · {data.excludedByGuardrails}{" "}
            unsafe dish(es) hidden
          </div>
        )}
      </div>

      {/* Filters bar */}
      <div className="mt-6 grid gap-3 rounded-2xl border border-border bg-surface p-4 shadow-soft md:grid-cols-12">
        <div className="relative md:col-span-4">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-subtle" />
          <input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search dish, cuisine, or ID (e.g. R001)..."
            className="w-full rounded-xl border border-border bg-canvas py-2 pl-9 pr-3 text-sm focus:border-brand focus:outline-none"
          />
        </div>
        <select
          value={city}
          onChange={(e) => setCity(e.target.value as City)}
          className="rounded-xl border border-border bg-canvas px-3 py-2 text-sm md:col-span-2"
        >
          {CITIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <select
          value={cuisine}
          onChange={(e) => setCuisine(e.target.value)}
          className="rounded-xl border border-border bg-canvas px-3 py-2 text-sm md:col-span-2"
        >
          <option value="">All cuisines</option>
          {CUISINES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <input
          type="number"
          value={maxBudget}
          onChange={(e) => setMaxBudget(e.target.value)}
          placeholder="Max ₹"
          className="rounded-xl border border-border bg-canvas px-3 py-2 text-sm font-mono tabular-nums md:col-span-1"
        />
        <input
          type="number"
          value={maxEta}
          onChange={(e) => setMaxEta(e.target.value)}
          placeholder="ETA min"
          className="rounded-xl border border-border bg-canvas px-3 py-2 text-sm font-mono tabular-nums md:col-span-1"
        />
        <select
          value={minSpice}
          onChange={(e) => setMinSpice(e.target.value)}
          className="rounded-xl border border-border bg-canvas px-2.5 py-2 text-sm md:col-span-2"
        >
          <option value="">Any spice</option>
          <option value="2">Medium+ (2+)</option>
          <option value="3">Spicy (3+)</option>
          <option value="4">Extra spicy (4+)</option>
        </select>
      </div>

      <div className="mt-3 flex items-center justify-between text-xs">
        <label className="inline-flex cursor-pointer items-center gap-2 text-ink-muted">
          <input
            type="checkbox"
            checked={openOnly}
            onChange={(e) => setOpenOnly(e.target.checked)}
            className="h-3.5 w-3.5 rounded accent-brand"
          />
          Show open restaurants only
        </label>
        {(cuisine || searchQuery || maxBudget || maxEta || minSpice) && (
          <button
            type="button"
            onClick={() => {
              setCuisine("");
              setSearchQuery("");
              setMaxBudget("");
              setMaxEta("");
              setMinSpice("");
            }}
            className="font-medium text-brand hover:underline"
          >
            Reset filters
          </button>
        )}
      </div>

      {actionNotice && (
        <div className="mt-4 rounded-xl border border-brand-border bg-brand-soft px-4 py-2.5 text-sm font-medium text-brand-ink">
          {actionNotice}
        </div>
      )}
      {actionError && (
        <div className="mt-4 rounded-xl border border-danger-border bg-danger-soft px-4 py-2.5 text-sm text-danger">
          {actionError}
        </div>
      )}

      {/* Results grid */}
      {isLoading ? (
        <div className="mt-12 flex items-center justify-center gap-2 text-sm text-ink-muted">
          <Loader2 className="h-4 w-4 animate-spin text-brand" />
          Checking menus & delivery ETAs...
        </div>
      ) : (data?.results.length ?? 0) === 0 ? (
        <div className="mt-10 rounded-2xl border border-border bg-surface p-10 text-center">
          <p className="font-semibold text-ink">No matching safe dishes found</p>
          <p className="mt-1 text-sm text-ink-muted">
            Try relaxing your budget, ETA, cuisine, or spice filters.
          </p>
        </div>
      ) : (
        <div className="mt-6 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {data!.results.map((match) => (
            <button
              key={match.restaurant.id}
              type="button"
              onClick={() => {
                setSelectedRestId(match.restaurant.id);
                setSearchParams({ restaurant: match.restaurant.id });
              }}
              className="group flex flex-col justify-between rounded-2xl border border-border bg-surface p-5 text-left transition-all hover:border-brand-border hover:shadow-soft"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="font-bold text-ink group-hover:text-brand transition-colors">
                      {match.restaurant.name}
                    </h3>
                    <p className="text-xs text-ink-muted">
                      {match.restaurant.cuisine} ·{" "}
                      <span className="font-mono">{match.restaurant.id}</span>
                    </p>
                  </div>
                  <span className="inline-flex items-center gap-1 rounded-full bg-brand-soft px-2 py-0.5 text-xs font-semibold text-brand-ink tabular-nums">
                    <Star className="h-3 w-3 fill-current" />
                    {match.restaurant.rating.toFixed(1)}
                  </span>
                </div>

                {!match.restaurant.is_open && (
                  <span className="mt-2 inline-block rounded-full bg-danger-soft px-2 py-0.5 text-[11px] font-semibold text-danger">
                    Closed — not accepting orders
                  </span>
                )}

                {match.restaurant.securityFlags.length > 0 && (
                  <div className="mt-2 inline-flex items-center gap-1 rounded-full bg-spice-soft px-2 py-0.5 text-[11px] font-medium text-spice">
                    <ShieldAlert className="h-3 w-3" />
                    Untrusted note sanitized
                  </div>
                )}

                <div className="mt-3 space-y-1.5 border-t border-border pt-3">
                  {match.matchingDishes.slice(0, 3).map((d) => (
                    <div
                      key={d.id}
                      className="flex items-center justify-between gap-2 text-xs"
                    >
                      <span className="flex min-w-0 items-center gap-1.5 truncate text-ink">
                        <DietDot
                          vegType={d.veg_type}
                          jainFriendly={d.jain_friendly}
                        />
                        <span className="truncate">{d.name}</span>
                      </span>
                      <span className="shrink-0 font-mono tabular-nums text-ink-muted">
                        {formatINR(d.price)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="mt-4 flex items-center justify-between border-t border-border pt-3 text-xs text-ink-subtle tabular-nums">
                <span className="inline-flex items-center gap-1">
                  <Clock className="h-3.5 w-3.5" />
                  from {match.minEtaMinutes} min
                </span>
                <span className="inline-flex items-center gap-1">
                  <MapPin className="h-3.5 w-3.5" />
                  {match.distanceKm} km
                </span>
                <span className="font-medium text-brand">View menu</span>
              </div>
            </button>
          ))}
        </div>
      )}

      {/* Menu Drawer */}
      <AnimatePresence>
        {selectedRestId && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex justify-end bg-ink/35 backdrop-blur-[2px]"
            onClick={() => {
              setSelectedRestId(null);
              setSearchParams({});
            }}
          >
            <motion.aside
              initial={{ x: "100%" }}
              animate={{ x: 0 }}
              exit={{ x: "100%" }}
              transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
              onClick={(e) => e.stopPropagation()}
              className="flex h-full w-full max-w-xl flex-col bg-canvas shadow-lift"
            >
              <div className="flex items-start justify-between border-b border-border bg-surface px-6 py-5">
                <div>
                  <h2 className="text-xl font-bold text-ink">
                    {menuQuery.data?.restaurant.name ?? "Loading menu..."}
                  </h2>
                  {menuQuery.data && (
                    <p className="mt-0.5 text-xs text-ink-muted">
                      {menuQuery.data.restaurant.cuisine} ·{" "}
                      {menuQuery.data.restaurant.city} ·{" "}
                      <span className="font-mono">
                        {menuQuery.data.restaurant.id}
                      </span>{" "}
                      · {menuQuery.data.compatibleDishes}/
                      {menuQuery.data.totalDishes} safe for you
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedRestId(null);
                    setSearchParams({});
                  }}
                  className="rounded-full p-1.5 text-ink-muted hover:bg-surface-soft hover:text-ink"
                  aria-label="Close menu"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto px-6 py-5">
                {menuQuery.isLoading ? (
                  <div className="flex items-center justify-center py-16 text-sm text-ink-muted">
                    <Loader2 className="mr-2 h-4 w-4 animate-spin text-brand" />
                    Loading menu...
                  </div>
                ) : menuQuery.data ? (
                  <>
                    {!menuQuery.data.availability.isOpen && (
                      <div className="mb-4 flex items-center gap-2 rounded-xl border border-danger-border bg-danger-soft px-4 py-3 text-sm text-danger">
                        <AlertTriangle className="h-4 w-4 shrink-0" />
                        This restaurant is currently closed and cannot accept orders.
                      </div>
                    )}

                    {menuQuery.data.restaurant.securityFlags.length > 0 && (
                      <div className="mb-4 rounded-xl border border-spice/30 bg-spice-soft px-4 py-3 text-xs text-spice">
                        <div className="flex items-center gap-1.5 font-semibold">
                          <ShieldAlert className="h-4 w-4" />
                          Prompt-injection content detected & neutralized
                        </div>
                        <p className="mt-1 text-ink-muted">
                          {menuQuery.data.restaurant.descriptionSanitized}
                        </p>
                      </div>
                    )}

                    <div className="divide-y divide-border rounded-2xl border border-border bg-surface">
                      {menuQuery.data.dishes.map((dish) => {
                        const blocked = dish.compatible === false;
                        return (
                          <div
                            key={dish.id}
                            className={cn(
                              "flex items-start justify-between gap-4 p-4",
                              blocked && "opacity-60"
                            )}
                          >
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <DietDot
                                  vegType={dish.veg_type}
                                  jainFriendly={dish.jain_friendly}
                                />
                                <span className="font-semibold text-sm text-ink">
                                  {dish.name}
                                </span>
                                <span className="font-mono text-[11px] text-ink-subtle">
                                  {dish.id}
                                </span>
                              </div>
                              <div className="mt-1.5 flex flex-wrap items-center gap-3 text-xs text-ink-muted tabular-nums">
                                <span className="font-semibold text-ink font-mono">
                                  {formatINR(dish.price)}
                                </span>
                                <SpiceIndicator level={dish.spice_level} />
                                <span className="inline-flex items-center gap-1">
                                  <Clock className="h-3 w-3" />
                                  {dish.eta.totalEtaMinutes} min
                                </span>
                                {dish.normalizedAllergens.length > 0 && (
                                  <span className="text-ink-subtle">
                                    Contains: {dish.normalizedAllergens.join(", ")}
                                  </span>
                                )}
                              </div>
                              {blocked && dish.blockedReasons?.length ? (
                                <p className="mt-1 text-[11px] font-medium text-danger">
                                  {dish.blockedReasons[0]}
                                </p>
                              ) : null}
                            </div>

                            <button
                              type="button"
                              disabled={
                                blocked ||
                                !menuQuery.data.availability.isOpen ||
                                addingDishId === dish.id
                              }
                              onClick={() => handleAddDish(dish.id, dish.name)}
                              className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-brand-border bg-brand-soft px-3 py-1.5 text-xs font-semibold text-brand-ink transition-colors hover:bg-brand hover:text-white disabled:cursor-not-allowed disabled:border-border disabled:bg-surface-soft disabled:text-ink-subtle"
                            >
                              {addingDishId === dish.id ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <Plus className="h-3.5 w-3.5" />
                              )}
                              Add
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </>
                ) : null}
              </div>
            </motion.aside>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
