import React, { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertTriangle,
  Clock,
  Loader2,
  MapPin,
  Minus,
  Plus,
  Search,
  ShieldAlert,
  SlidersHorizontal,
  Star,
  X,
} from "lucide-react";
import { DietDot, SpiceIndicator } from "../components/DietBadge";
import { api, ApiClientError } from "../lib/api";
import { getCuisineImage } from "../lib/images";
import { useAppStore } from "../lib/store";
import { CITIES, CUISINES, type City, type Diet } from "../lib/types";
import { cn, formatDietLabel, formatINR } from "../lib/utils";

type SortOption =
  | "relevance"
  | "rating"
  | "eta"
  | "price_asc"
  | "price_desc"
  | "distance";

export default function ExplorePage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const {
    user,
    selectedCity,
    setSelectedCity,
    cart,
    setCart,
    setCartDrawerOpen,
    setActivePreview,
    announce,
  } = useAppStore();

  // Initialize filters from URL params so state survives refresh & link sharing
  const city = (searchParams.get("city") as City) || selectedCity || user?.city || "Bengaluru";
  const cuisine = searchParams.get("cuisine") ?? "";
  const searchQuery = searchParams.get("q") ?? "";
  const dietFilter = (searchParams.get("diet") as Diet | "") ?? "";
  const maxBudget = searchParams.get("maxBudget") ?? "";
  const maxEta = searchParams.get("maxEta") ?? "";
  const minSpice = searchParams.get("minSpice") ?? "";
  const sortBy = (searchParams.get("sortBy") as SortOption) || "relevance";
  const openOnly = searchParams.get("openOnly") !== "false";
  const selectedRestId = searchParams.get("restaurant");

  const [draftSearch, setDraftSearch] = useState(searchQuery);
  const [menuSearch, setMenuSearch] = useState("");
  const [filtersOpenMobile, setFiltersOpenMobile] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyDishId, setBusyDishId] = useState<string | null>(null);
  const [replaceConflict, setReplaceConflict] = useState<{
    dishId: string;
    dishName: string;
    message: string;
  } | null>(null);

  const menuCloseBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    setDraftSearch(searchQuery);
  }, [searchQuery]);

  // Keep global selectedCity aligned with URL city when changed in header
  useEffect(() => {
    const urlCity = searchParams.get("city");
    if (!urlCity && selectedCity && selectedCity !== city) {
      updateParam("city", selectedCity);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedCity]);

  const updateParam = (key: string, value: string | null) => {
    const next = new URLSearchParams(searchParams);
    if (value === null || value === "") next.delete(key);
    else next.set(key, value);
    setSearchParams(next, { replace: true });
  };

  const resetFilters = () => {
    const next = new URLSearchParams();
    next.set("city", city);
    setDraftSearch("");
    setSearchParams(next, { replace: true });
  };

  // Escape-to-close + focus entry for menu dialog
  useEffect(() => {
    if (!selectedRestId) return;
    setMenuSearch("");
    const t = setTimeout(() => menuCloseBtnRef.current?.focus(), 40);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") updateParam("restaurant", null);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      clearTimeout(t);
      window.removeEventListener("keydown", onKey);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedRestId]);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: [
      "restaurants-search",
      city,
      cuisine,
      searchQuery,
      dietFilter,
      maxBudget,
      maxEta,
      minSpice,
      sortBy,
      openOnly,
    ],
    queryFn: () =>
      api.searchRestaurants({
        city,
        cuisine: cuisine || undefined,
        query: searchQuery || undefined,
        diet: dietFilter || undefined,
        maxBudget: maxBudget ? Number(maxBudget) : undefined,
        maxEtaMinutes: maxEta ? Number(maxEta) : undefined,
        minSpiceLevel: minSpice !== "" ? Number(minSpice) : undefined,
        sortBy,
        openOnly,
        limit: 24,
      }),
  });

  const menuQuery = useQuery({
    queryKey: ["restaurant-menu", selectedRestId],
    queryFn: () => api.getMenu(selectedRestId!),
    enabled: Boolean(selectedRestId),
  });

  const filteredMenuDishes = useMemo(() => {
    const dishes = menuQuery.data?.dishes ?? [];
    const q = menuSearch.trim().toLowerCase();
    if (!q) return dishes;
    return dishes.filter(
      (d) =>
        d.name.toLowerCase().includes(q) ||
        d.normalizedAllergens.some((a) => a.includes(q)) ||
        (d.jain_friendly && "jain".includes(q))
    );
  }, [menuQuery.data?.dishes, menuSearch]);

  // Quick lookup for live quantity of each dish in cart
  const cartQtyMap = useMemo(() => {
    const map = new Map<string, { qty: number; itemId: string }>();
    for (const item of cart?.items ?? []) {
      map.set(item.dishId, { qty: item.quantity, itemId: item.itemId });
    }
    return map;
  }, [cart?.items]);

  const handleAddDish = async (
    dishId: string,
    dishName: string,
    replaceCart = false
  ) => {
    setActionError(null);
    setReplaceConflict(null);
    setBusyDishId(dishId);
    try {
      const updated = await api.addToCart({
        dishId,
        quantity: 1,
        replaceCart,
      });
      setCart(updated);
      setActivePreview(null);
      queryClient.invalidateQueries({ queryKey: ["cart"] });
      announce(`Added ${dishName} to cart. Total ${formatINR(updated.total)}.`);
    } catch (err) {
      if (
        err instanceof ApiClientError &&
        err.code === "CROSS_RESTAURANT_CART"
      ) {
        setReplaceConflict({ dishId, dishName, message: err.message });
      } else {
        setActionError(
          err instanceof ApiClientError ? err.message : "Could not add dish."
        );
      }
    } finally {
      setBusyDishId(null);
    }
  };

  const handleAdjustDishQty = async (
    dishId: string,
    dishName: string,
    nextQty: number
  ) => {
    const entry = cartQtyMap.get(dishId);
    if (!entry) return;
    setActionError(null);
    setBusyDishId(dishId);
    try {
      const updated = await api.updateCartItem(entry.itemId, nextQty);
      setCart(updated);
      setActivePreview(null);
      queryClient.invalidateQueries({ queryKey: ["cart"] });
      announce(
        nextQty === 0
          ? `Removed ${dishName} from cart.`
          : `Updated ${dishName} to ${nextQty}.`
      );
    } catch (err) {
      setActionError(
        err instanceof ApiClientError ? err.message : "Could not update quantity."
      );
    } finally {
      setBusyDishId(null);
    }
  };

  const activeFilters = [
    cuisine ? { key: "cuisine", label: cuisine } : null,
    dietFilter ? { key: "diet", label: formatDietLabel(dietFilter) } : null,
    maxBudget ? { key: "maxBudget", label: `≤ ₹${maxBudget}` } : null,
    maxEta ? { key: "maxEta", label: `≤ ${maxEta} min` } : null,
    minSpice ? { key: "minSpice", label: `Spice ${minSpice}+` } : null,
    searchQuery ? { key: "q", label: `"${searchQuery}"` } : null,
    !openOnly ? { key: "openOnly", label: "Including closed" } : null,
  ].filter(Boolean) as Array<{ key: string; label: string }>;

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-8 sm:py-8">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-ink sm:text-3xl">
            Restaurants in {city}
          </h1>
          <p className="mt-1 text-sm text-ink-muted">
            Filtered for{" "}
            <span className="font-semibold text-ink">
              {formatDietLabel(user?.diet ?? "veg")}
            </span>
            {user?.allergens?.length
              ? ` · avoiding ${user.allergens.join(", ")}`
              : ""}
            .
          </p>
        </div>
        {data && (
          <p className="text-xs font-medium text-ink-subtle tabular-nums">
            {data.totalRestaurants} restaurant
            {data.totalRestaurants === 1 ? "" : "s"}
            {data.excludedByGuardrails > 0
              ? ` · ${data.excludedByGuardrails} unsafe dishes hidden`
              : ""}
          </p>
        )}
      </div>

      {/* Search + Sort + Filter toggle row */}
      <div className="mt-5 flex flex-col gap-3 md:flex-row md:items-center">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            updateParam("q", draftSearch.trim());
          }}
          className="relative flex flex-1 items-center"
        >
          <Search className="pointer-events-none absolute left-3.5 h-4 w-4 text-ink-subtle" />
          <label htmlFor="explore-search" className="sr-only">
            Search restaurants or dishes
          </label>
          <input
            id="explore-search"
            value={draftSearch}
            onChange={(e) => setDraftSearch(e.target.value)}
            placeholder="Search dishes, cuisines, or kitchens..."
            className="w-full rounded-xl border border-border bg-surface py-2.5 pl-10 pr-20 text-sm shadow-sm focus:border-brand focus:outline-none"
          />
          <button
            type="submit"
            className="absolute right-1.5 rounded-lg bg-brand px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-hover"
          >
            Search
          </button>
        </form>

        <div className="flex items-center gap-2">
          <label className="sr-only" htmlFor="sort-select">
            Sort restaurants
          </label>
          <select
            id="sort-select"
            value={sortBy}
            onChange={(e) => updateParam("sortBy", e.target.value)}
            className="rounded-xl border border-border bg-surface px-3 py-2.5 text-sm text-ink"
          >
            <option value="relevance">Sort: Relevance</option>
            <option value="rating">Sort: Highest rated</option>
            <option value="eta">Sort: Fastest ETA</option>
            <option value="price_asc">Sort: Price low–high</option>
            <option value="price_desc">Sort: Price high–low</option>
            <option value="distance">Sort: Nearest</option>
          </select>

          <button
            type="button"
            onClick={() => setFiltersOpenMobile((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-surface px-3 py-2.5 text-sm font-medium text-ink md:hidden"
          >
            <SlidersHorizontal className="h-4 w-4" />
            Filters
          </button>
        </div>
      </div>

      {/* Filter controls bar */}
      <div
        className={cn(
          "mt-3 grid gap-2.5 rounded-2xl border border-border bg-surface p-3.5 md:grid-cols-6",
          filtersOpenMobile ? "grid" : "hidden md:grid"
        )}
      >
        <select
          aria-label="City"
          value={city}
          onChange={(e) => {
            const c = e.target.value as City;
            setSelectedCity(c);
            updateParam("city", c);
          }}
          className="rounded-xl border border-border bg-canvas px-3 py-2 text-sm"
        >
          {CITIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>

        <select
          aria-label="Cuisine"
          value={cuisine}
          onChange={(e) => updateParam("cuisine", e.target.value)}
          className="rounded-xl border border-border bg-canvas px-3 py-2 text-sm"
        >
          <option value="">All cuisines</option>
          {CUISINES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>

        <select
          aria-label="Diet filter"
          value={dietFilter}
          onChange={(e) => updateParam("diet", e.target.value)}
          className="rounded-xl border border-border bg-canvas px-3 py-2 text-sm"
        >
          <option value="">Profile diet ({formatDietLabel(user?.diet ?? "veg")})</option>
          <option value="veg">Veg only</option>
          <option value="jain">Jain friendly</option>
          <option value="eggetarian">Eggetarian</option>
          <option value="nonveg">Non-Veg</option>
        </select>

        <input
          type="number"
          aria-label="Maximum budget in rupees"
          min={50}
          value={maxBudget}
          onChange={(e) => updateParam("maxBudget", e.target.value)}
          placeholder="Max total ₹"
          className="rounded-xl border border-border bg-canvas px-3 py-2 text-sm font-mono tabular-nums"
        />

        <input
          type="number"
          aria-label="Maximum ETA in minutes"
          min={10}
          value={maxEta}
          onChange={(e) => updateParam("maxEta", e.target.value)}
          placeholder="Max ETA (min)"
          className="rounded-xl border border-border bg-canvas px-3 py-2 text-sm font-mono tabular-nums"
        />

        <select
          aria-label="Minimum spice level"
          value={minSpice}
          onChange={(e) => updateParam("minSpice", e.target.value)}
          className="rounded-xl border border-border bg-canvas px-3 py-2 text-sm"
        >
          <option value="">Any spice</option>
          <option value="2">Medium (2+)</option>
          <option value="3">Spicy (3+)</option>
          <option value="4">Extra spicy (4+)</option>
        </select>

        <label className="col-span-full flex cursor-pointer items-center gap-2 pt-1 text-xs text-ink-muted">
          <input
            type="checkbox"
            checked={openOnly}
            onChange={(e) =>
              updateParam("openOnly", e.target.checked ? null : "false")
            }
            className="h-3.5 w-3.5 rounded accent-brand"
          />
          Show open restaurants only
        </label>
      </div>

      {/* Active filter pills */}
      {activeFilters.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {activeFilters.map((f) => (
            <button
              key={f.key}
              type="button"
              onClick={() => updateParam(f.key, null)}
              className="inline-flex items-center gap-1.5 rounded-full border border-brand-border bg-brand-soft px-3 py-1 text-xs font-medium text-brand-ink hover:bg-brand hover:text-white transition-colors"
            >
              {f.label}
              <X className="h-3 w-3" />
            </button>
          ))}
          <button
            type="button"
            onClick={resetFilters}
            className="text-xs font-semibold text-ink-muted underline hover:text-ink"
          >
            Reset all
          </button>
        </div>
      )}

      {actionError && (
        <div
          role="alert"
          className="mt-4 rounded-xl border border-danger-border bg-danger-soft px-4 py-2.5 text-sm text-danger"
        >
          {actionError}
        </div>
      )}

      {/* Results grid */}
      {isLoading ? (
        <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <div
              key={i}
              className="overflow-hidden rounded-2xl border border-border bg-surface"
            >
              <div className="aspect-[4/3] animate-pulse bg-surface-soft" />
              <div className="space-y-2 p-4">
                <div className="h-4 w-2/3 animate-pulse rounded bg-surface-soft" />
                <div className="h-3 w-1/2 animate-pulse rounded bg-surface-soft" />
              </div>
            </div>
          ))}
        </div>
      ) : isError ? (
        <div className="mt-8 rounded-2xl border border-danger-border bg-danger-soft p-8 text-center">
          <p className="font-semibold text-danger">
            Unable to load restaurants right now.
          </p>
          <p className="mt-1 text-xs text-ink-muted">
            Check your connection and try again.
          </p>
          <button
            type="button"
            onClick={() => refetch()}
            className="mt-4 rounded-xl bg-danger px-4 py-2 text-xs font-semibold text-white"
          >
            Retry
          </button>
        </div>
      ) : (data?.results.length ?? 0) === 0 ? (
        <div className="mt-8 rounded-2xl border border-dashed border-border bg-surface p-10 text-center">
          <p className="font-semibold text-ink">
            No matching dishes found in {city}
          </p>
          <p className="mt-1 text-sm text-ink-muted">
            Try raising your budget or ETA, or switching cuisines.
          </p>
          <button
            type="button"
            onClick={resetFilters}
            className="mt-4 rounded-xl bg-brand px-4 py-2 text-xs font-semibold text-white hover:bg-brand-hover"
          >
            Reset filters
          </button>
        </div>
      ) : (
        <div className="mt-6 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {data!.results.map((match) => (
            <button
              key={match.restaurant.id}
              type="button"
              onClick={() => updateParam("restaurant", match.restaurant.id)}
              className="group flex flex-col overflow-hidden rounded-2xl border border-border bg-surface text-left transition-all hover:border-brand-border hover:shadow-soft"
            >
              <div className="relative aspect-[4/3] w-full overflow-hidden bg-surface-soft">
                <img
                  src={getCuisineImage(match.restaurant.cuisine)}
                  alt={`${match.restaurant.name} — ${match.restaurant.cuisine}`}
                  loading="lazy"
                  decoding="async"
                  className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                />
                <span
                  className={cn(
                    "absolute left-3 top-3 rounded-full px-2.5 py-0.5 text-[11px] font-semibold backdrop-blur-sm",
                    match.restaurant.is_open
                      ? "bg-surface/95 text-brand-ink"
                      : "bg-ink/85 text-white"
                  )}
                >
                  {match.restaurant.is_open ? "Open" : "Closed"}
                </span>
              </div>

              <div className="flex flex-1 flex-col justify-between p-4">
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h2 className="truncate text-base font-bold text-ink group-hover:text-brand transition-colors">
                        {match.restaurant.name}
                      </h2>
                      <p className="text-xs text-ink-muted">
                        {match.restaurant.cuisine}
                      </p>
                    </div>
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-brand-soft px-2 py-0.5 text-xs font-semibold text-brand-ink tabular-nums">
                      <Star className="h-3 w-3 fill-current" />
                      {match.restaurant.rating.toFixed(1)}
                    </span>
                  </div>

                  <div className="mt-3 space-y-1.5 border-t border-border pt-2.5">
                    {match.matchingDishes.slice(0, 2).map((d) => (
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

                <div className="mt-4 flex items-center justify-between border-t border-border pt-2.5 text-xs text-ink-subtle tabular-nums">
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-3.5 w-3.5" />
                    from {match.minEtaMinutes} min
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="h-3.5 w-3.5" />
                    {match.distanceKm} km
                  </span>
                  <span className="font-semibold text-brand">View menu</span>
                </div>
              </div>
            </button>
          ))}
        </div>
      )}

      {/* Restaurant Menu Sheet */}
      <AnimatePresence>
        {selectedRestId && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex justify-end bg-ink/40 backdrop-blur-[2px]"
            onClick={() => updateParam("restaurant", null)}
          >
            <motion.aside
              role="dialog"
              aria-modal="true"
              aria-label={menuQuery.data?.restaurant.name ?? "Restaurant menu"}
              initial={{ x: "100%" }}
              animate={{ x: 0 }}
              exit={{ x: "100%" }}
              transition={{ duration: 0.26, ease: [0.16, 1, 0.3, 1] }}
              onClick={(e) => e.stopPropagation()}
              className="flex h-full w-full max-w-2xl flex-col bg-canvas shadow-lift"
            >
              {/* Menu header */}
              <div className="flex items-start justify-between gap-3 border-b border-border bg-surface px-5 py-4 sm:px-6">
                <div className="min-w-0">
                  <h2 className="truncate text-xl font-bold text-ink">
                    {menuQuery.data?.restaurant.name ?? "Loading menu..."}
                  </h2>
                  {menuQuery.data && (
                    <p className="mt-0.5 text-xs text-ink-muted">
                      {menuQuery.data.restaurant.cuisine} ·{" "}
                      {menuQuery.data.restaurant.city} ·{" "}
                      {menuQuery.data.availability.openHours} ·{" "}
                      {menuQuery.data.compatibleDishes} of{" "}
                      {menuQuery.data.totalDishes} dishes match your profile
                    </p>
                  )}
                </div>
                <button
                  ref={menuCloseBtnRef}
                  type="button"
                  onClick={() => updateParam("restaurant", null)}
                  aria-label="Close menu"
                  className="shrink-0 rounded-full p-1.5 text-ink-muted hover:bg-surface-soft hover:text-ink"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              {/* Search inside menu */}
              <div className="border-b border-border bg-surface px-5 py-3 sm:px-6">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-subtle" />
                  <label htmlFor="menu-search" className="sr-only">
                    Search dishes in this menu
                  </label>
                  <input
                    id="menu-search"
                    value={menuSearch}
                    onChange={(e) => setMenuSearch(e.target.value)}
                    placeholder="Search dishes, allergens, or Jain..."
                    className="w-full rounded-xl border border-border bg-canvas py-2 pl-9 pr-3 text-sm focus:border-brand focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex-1 overflow-y-auto px-5 py-4 pb-safe sm:px-6">
                {replaceConflict && (
                  <div
                    role="alert"
                    className="mb-4 rounded-2xl border border-spice/40 bg-spice-soft p-4 text-xs"
                  >
                    <p className="font-semibold text-spice">
                      Replace your current cart?
                    </p>
                    <p className="mt-1 text-ink-muted">
                      {replaceConflict.message}
                    </p>
                    <div className="mt-3 flex gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          handleAddDish(
                            replaceConflict.dishId,
                            replaceConflict.dishName,
                            true
                          )
                        }
                        className="rounded-lg bg-brand px-3 py-1.5 font-semibold text-white hover:bg-brand-hover"
                      >
                        Replace cart & add
                      </button>
                      <button
                        type="button"
                        onClick={() => setReplaceConflict(null)}
                        className="rounded-lg border border-border bg-surface px-3 py-1.5 font-semibold text-ink"
                      >
                        Keep existing cart
                      </button>
                    </div>
                  </div>
                )}

                {menuQuery.isLoading ? (
                  <div className="flex items-center justify-center py-16 text-sm text-ink-muted">
                    <Loader2 className="mr-2 h-4 w-4 animate-spin text-brand" />
                    Loading menu...
                  </div>
                ) : menuQuery.isError ? (
                  <div className="rounded-2xl border border-danger-border bg-danger-soft p-6 text-center text-sm text-danger">
                    <p className="font-semibold">Could not load this menu.</p>
                    <button
                      type="button"
                      onClick={() => menuQuery.refetch()}
                      className="mt-3 rounded-lg bg-danger px-3.5 py-1.5 text-xs font-semibold text-white"
                    >
                      Retry
                    </button>
                  </div>
                ) : menuQuery.data ? (
                  <>
                    {!menuQuery.data.availability.isOpen && (
                      <div className="mb-4 flex items-center gap-2 rounded-xl border border-danger-border bg-danger-soft px-4 py-3 text-sm text-danger">
                        <AlertTriangle className="h-4 w-4 shrink-0" />
                        This kitchen is currently closed and cannot accept orders.
                      </div>
                    )}

                    {menuQuery.data.restaurant.securityFlags.length > 0 && (
                      <div className="mb-4 rounded-xl border border-spice/30 bg-spice-soft px-4 py-3 text-xs text-spice">
                        <div className="flex items-center gap-1.5 font-semibold">
                          <ShieldAlert className="h-4 w-4 shrink-0" />
                          Untrusted kitchen note filtered for safety
                        </div>
                        <p className="mt-1 text-ink-muted">
                          {menuQuery.data.restaurant.descriptionSanitized}
                        </p>
                      </div>
                    )}

                    <div className="divide-y divide-border rounded-2xl border border-border bg-surface">
                      {filteredMenuDishes.map((dish) => {
                        const blocked = dish.compatible === false;
                        const inCart = cartQtyMap.get(dish.id);
                        return (
                          <div
                            key={dish.id}
                            className={cn(
                              "flex items-start justify-between gap-4 p-4",
                              blocked && "bg-surface-soft/50"
                            )}
                          >
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <DietDot
                                  vegType={dish.veg_type}
                                  jainFriendly={dish.jain_friendly}
                                />
                                <span className="text-sm font-semibold text-ink">
                                  {dish.name}
                                </span>
                                <span className="rounded bg-surface-soft px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-ink-muted">
                                  {dish.veg_type === "nonveg"
                                    ? "Non-veg"
                                    : dish.veg_type}
                                </span>
                              </div>
                              <div className="mt-1.5 flex flex-wrap items-center gap-3 text-xs text-ink-muted tabular-nums">
                                <span className="font-mono font-semibold text-ink">
                                  {formatINR(dish.price)}
                                </span>
                                <SpiceIndicator level={dish.spice_level} />
                                <span className="inline-flex items-center gap-1">
                                  <Clock className="h-3 w-3" />
                                  ~{dish.eta.totalEtaMinutes} min
                                </span>
                              </div>

                              <p className="mt-1 text-[11px] text-ink-subtle">
                                {dish.allergensUncertain
                                  ? "Allergen info incomplete — verify before ordering."
                                  : dish.normalizedAllergens.length > 0
                                    ? `Contains: ${dish.normalizedAllergens.join(", ")}`
                                    : "No listed allergens from dataset"}
                              </p>

                              {blocked && dish.blockedReasons?.length ? (
                                <p className="mt-1 text-[11px] font-semibold text-danger">
                                  Blocked: {dish.blockedReasons[0]}
                                </p>
                              ) : null}
                            </div>

                            <div className="shrink-0">
                              {inCart ? (
                                <div className="inline-flex items-center rounded-xl border border-brand bg-brand-soft">
                                  <button
                                    type="button"
                                    disabled={busyDishId === dish.id}
                                    onClick={() =>
                                      handleAdjustDishQty(
                                        dish.id,
                                        dish.name,
                                        inCart.qty - 1
                                      )
                                    }
                                    aria-label={`Decrease quantity of ${dish.name}`}
                                    className="p-2 text-brand-ink hover:bg-brand hover:text-white rounded-l-xl"
                                  >
                                    <Minus className="h-3.5 w-3.5" />
                                  </button>
                                  <span className="w-7 text-center font-mono text-xs font-bold tabular-nums text-brand-ink">
                                    {inCart.qty}
                                  </span>
                                  <button
                                    type="button"
                                    disabled={busyDishId === dish.id}
                                    onClick={() =>
                                      handleAdjustDishQty(
                                        dish.id,
                                        dish.name,
                                        inCart.qty + 1
                                      )
                                    }
                                    aria-label={`Increase quantity of ${dish.name}`}
                                    className="p-2 text-brand-ink hover:bg-brand hover:text-white rounded-r-xl"
                                  >
                                    <Plus className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  disabled={
                                    blocked ||
                                    !menuQuery.data.availability.isOpen ||
                                    busyDishId === dish.id
                                  }
                                  onClick={() =>
                                    handleAddDish(dish.id, dish.name)
                                  }
                                  className="inline-flex items-center gap-1 rounded-xl border border-brand-border bg-brand-soft px-3.5 py-2 text-xs font-semibold text-brand-ink transition-colors hover:bg-brand hover:text-white disabled:cursor-not-allowed disabled:border-border disabled:bg-surface-soft disabled:text-ink-subtle"
                                >
                                  {busyDishId === dish.id ? (
                                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                  ) : (
                                    <Plus className="h-3.5 w-3.5" />
                                  )}
                                  Add
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                      {filteredMenuDishes.length === 0 && (
                        <p className="p-6 text-center text-sm text-ink-muted">
                          No dishes match "{menuSearch}".
                        </p>
                      )}
                    </div>
                  </>
                ) : null}
              </div>

              {/* Sticky cart footer inside menu sheet when cart has items */}
              {cart && cart.itemCount > 0 && (
                <div className="border-t border-border bg-surface px-5 py-3 pb-safe sm:px-6">
                  <button
                    type="button"
                    onClick={() => {
                      updateParam("restaurant", null);
                      setCartDrawerOpen(true);
                    }}
                    className="flex w-full items-center justify-between rounded-xl bg-brand px-4 py-3 text-sm font-semibold text-white hover:bg-brand-hover"
                  >
                    <span className="tabular-nums">
                      {cart.itemCount} item{cart.itemCount > 1 ? "s" : ""} ·{" "}
                      {formatINR(cart.total)}
                    </span>
                    <span>View cart</span>
                  </button>
                </div>
              )}
            </motion.aside>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
