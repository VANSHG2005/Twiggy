import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { motion } from "framer-motion";
import {
  ArrowRight,
  Clock,
  MapPin,
  Search,
  ShoppingBag,
  Sparkles,
  Star,
  User,
  Utensils,
} from "lucide-react";
import CartDrawer from "../components/CartDrawer";
import OrderPreviewModal from "../components/OrderPreviewModal";
import { api } from "../lib/api";
import { getCuisineImage, HERO_IMAGE } from "../lib/images";
import { useAppStore } from "../lib/store";
import { CITIES, CUISINES, type City } from "../lib/types";
import { cn } from "../lib/utils";

const EXAMPLE_REQUESTS = [
  "Spicy veg under ₹300 in 30 min, no peanuts",
  "Light Jain lunch",
  "High-rated biryani",
];

export default function LandingPage() {
  const navigate = useNavigate();
  const {
    user,
    selectedCity,
    setSelectedCity,
    cart,
    setCart,
    setCartDrawerOpen,
    activePreview,
    setActivePreview,
    setPendingPrompt,
    announce,
  } = useAppStore();

  const [heroInput, setHeroInput] = useState("");

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["featured-restaurants", selectedCity],
    queryFn: () => api.featuredRestaurants(selectedCity, 6),
  });

  const handleSearchOrGenie = (text: string, mode: "explore" | "genie") => {
    const trimmed = text.trim();
    if (mode === "explore") {
      const qs = new URLSearchParams({ city: selectedCity });
      if (trimmed) qs.set("q", trimmed);
      navigate(user ? `/explore?${qs.toString()}` : `/auth`);
      return;
    }
    if (trimmed) setPendingPrompt(trimmed);
    navigate(user ? "/genie" : "/auth");
  };

  return (
    <div className="min-h-dvh bg-canvas text-ink">
      <a href="#main-content" className="skip-link">
        Skip to content
      </a>

      {/* Compact auth-aware header */}
      <header className="sticky top-0 z-40 border-b border-border/80 bg-canvas/95 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-2 px-4 sm:h-16 sm:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <Link to="/" className="flex shrink-0 items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-brand text-white">
                <Utensils className="h-4 w-4" />
              </span>
              <span className="text-[16px] font-bold tracking-tight text-ink">
                Twiggy <span className="text-brand">Genie</span>
              </span>
            </Link>

            <label className="relative hidden items-center sm:inline-flex">
              <MapPin className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-brand" />
              <span className="sr-only">Choose city</span>
              <select
                value={selectedCity}
                onChange={(e) => setSelectedCity(e.target.value as City)}
                className="cursor-pointer rounded-full border border-border bg-surface py-1.5 pl-8 pr-3 text-xs font-semibold text-ink hover:border-brand-border"
              >
                {CITIES.map((city) => (
                  <option key={city} value={city}>
                    {city}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <nav
            aria-label="Primary"
            className="hidden items-center gap-6 text-sm font-medium text-ink-muted md:flex"
          >
            <Link
              to={user ? `/explore?city=${selectedCity}` : "/auth"}
              className="hover:text-ink transition-colors"
            >
              Explore
            </Link>
            <Link
              to={user ? "/genie" : "/auth"}
              className="hover:text-ink transition-colors"
            >
              Genie
            </Link>
            {user && (
              <Link to="/orders" className="hover:text-ink transition-colors">
                Orders
              </Link>
            )}
          </nav>

          <div className="flex shrink-0 items-center gap-2">
            {user ? (
              <>
                <Link
                  to="/profile"
                  aria-label="Account"
                  className="hidden rounded-full p-2 text-ink-muted hover:bg-surface-soft hover:text-ink sm:inline-flex"
                >
                  <User className="h-4 w-4" />
                </Link>
                <button
                  type="button"
                  onClick={() => setCartDrawerOpen(true)}
                  aria-label={`Open cart, ${cart?.itemCount ?? 0} items`}
                  className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface px-3 py-1.5 text-xs font-semibold text-ink hover:border-brand-border hover:bg-brand-soft"
                >
                  <ShoppingBag className="h-3.5 w-3.5 text-brand" />
                  <span className="font-mono tabular-nums">
                    {cart?.itemCount ?? 0}
                  </span>
                </button>
                <Link
                  to="/explore"
                  className="hidden rounded-full bg-brand px-4 py-2 text-xs font-semibold text-white hover:bg-brand-hover sm:inline-flex"
                >
                  Order now
                </Link>
              </>
            ) : (
              <>
                <Link
                  to="/auth"
                  className="rounded-full px-3 py-1.5 text-sm font-medium text-ink-muted hover:text-ink transition-colors"
                >
                  Log in
                </Link>
                <Link
                  to="/auth?mode=signup"
                  className="inline-flex items-center gap-1.5 rounded-full bg-brand px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-brand-hover sm:text-sm"
                >
                  Start ordering
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      <main id="main-content">
        {/* Food-led first viewport */}
        <section className="mx-auto max-w-6xl px-4 pb-12 pt-8 sm:px-8 sm:pb-16 sm:pt-14">
          <div className="grid items-center gap-8 lg:grid-cols-12 lg:gap-12">
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
              className="lg:col-span-6"
            >
              <h1 className="text-balance text-4xl font-extrabold leading-[1.06] tracking-[-0.035em] text-ink sm:text-5xl">
                Great meals in {selectedCity}, checked for every diet and allergy.
              </h1>
              <p className="mt-4 max-w-xl text-base leading-relaxed text-ink-muted sm:text-lg">
                Browse local kitchens across six Indian cities or describe what you want to Genie—prices, ETAs, allergens, and final confirmation are always verified before placing an order.
              </p>

              {/* Prominent search / Genie bar */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleSearchOrGenie(heroInput, "explore");
                }}
                className="mt-6 flex items-center gap-2 rounded-2xl border border-border bg-surface p-2 shadow-soft focus-within:border-brand"
              >
                <Search className="ml-2 h-4 w-4 shrink-0 text-ink-subtle" />
                <label htmlFor="hero-search" className="sr-only">
                  Search dishes or ask Genie
                </label>
                <input
                  id="hero-search"
                  type="text"
                  value={heroInput}
                  onChange={(e) => setHeroInput(e.target.value)}
                  placeholder="Search dishes or ask Genie..."
                  className="min-w-0 flex-1 bg-transparent py-2 text-sm text-ink placeholder:text-ink-subtle focus:outline-none"
                />
                <button
                  type="submit"
                  className="shrink-0 rounded-xl bg-brand px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-brand-hover"
                >
                  Search
                </button>
              </form>

              {/* Clear primary + secondary CTAs visible on small screens */}
              <div className="mt-4 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => handleSearchOrGenie(heroInput, "explore")}
                  className="inline-flex items-center gap-2 rounded-full bg-ink px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-ink/90"
                >
                  Explore restaurants
                  <ArrowRight className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => handleSearchOrGenie(heroInput, "genie")}
                  className="inline-flex items-center gap-1.5 rounded-full border border-brand-border bg-brand-soft px-4 py-2.5 text-sm font-semibold text-brand-ink transition-colors hover:bg-brand hover:text-white"
                >
                  <Sparkles className="h-4 w-4" />
                  Ask Genie
                </button>
              </div>

              <div className="mt-4 flex flex-wrap gap-2">
                {EXAMPLE_REQUESTS.map((req) => (
                  <button
                    key={req}
                    type="button"
                    onClick={() => handleSearchOrGenie(req, "genie")}
                    className="rounded-full border border-border bg-surface px-3 py-1 text-xs font-medium text-ink-muted transition-colors hover:border-brand-border hover:text-brand-ink"
                  >
                    {req}
                  </button>
                ))}
              </div>
            </motion.div>

            {/* Composed hero food image */}
            <motion.div
              initial={{ opacity: 0, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
              className="lg:col-span-6"
            >
              <div className="overflow-hidden rounded-3xl border border-border bg-surface-soft shadow-lift aspect-[16/10]">
                <img
                  src={HERO_IMAGE}
                  alt="Indian feast with masala dosa, paneer curry, naan, and fresh chutneys"
                  className="h-full w-full object-cover"
                  loading="eager"
                  decoding="async"
                />
              </div>
            </motion.div>
          </div>
        </section>

        {/* Cuisine browsing with image-led cards */}
        <section
          aria-labelledby="cuisines-heading"
          className="border-t border-border bg-surface py-12 sm:py-16"
        >
          <div className="mx-auto max-w-6xl px-4 sm:px-8">
            <div className="flex items-end justify-between gap-4">
              <h2
                id="cuisines-heading"
                className="text-2xl font-bold tracking-tight text-ink sm:text-3xl"
              >
                Browse by cuisine
              </h2>
              <Link
                to={user ? `/explore?city=${selectedCity}` : "/auth"}
                className="text-sm font-semibold text-brand hover:underline"
              >
                See all
              </Link>
            </div>

            <div className="mt-6 grid grid-cols-2 gap-3.5 sm:grid-cols-4 lg:gap-4">
              {CUISINES.map((cuisine) => (
                <button
                  key={cuisine}
                  type="button"
                  onClick={() => {
                    const qs = new URLSearchParams({
                      city: selectedCity,
                      cuisine,
                    });
                    navigate(user ? `/explore?${qs.toString()}` : "/auth");
                  }}
                  className="group overflow-hidden rounded-2xl border border-border bg-canvas text-left transition-all hover:border-brand-border hover:shadow-soft"
                >
                  <div className="aspect-[4/3] w-full overflow-hidden bg-surface-soft">
                    <img
                      src={getCuisineImage(cuisine)}
                      alt={cuisine}
                      loading="lazy"
                      decoding="async"
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                    />
                  </div>
                  <div className="px-3.5 py-2.5">
                    <span className="text-sm font-semibold text-ink group-hover:text-brand transition-colors">
                      {cuisine}
                    </span>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* Featured real restaurants */}
        <section
          id="featured"
          aria-labelledby="featured-heading"
          className="mx-auto max-w-6xl px-4 py-12 sm:px-8 sm:py-16"
        >
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div>
              <h2
                id="featured-heading"
                className="text-2xl font-bold tracking-tight text-ink sm:text-3xl"
              >
                Popular kitchens in {selectedCity}
              </h2>
              <p className="mt-1 text-sm text-ink-muted">
                Open right now and ready to prepare your order.
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter featured restaurants by city">
              {CITIES.map((city) => (
                <button
                  key={city}
                  type="button"
                  onClick={() => setSelectedCity(city)}
                  className={cn(
                    "rounded-full px-3 py-1.5 text-xs font-medium transition-colors",
                    selectedCity === city
                      ? "bg-brand text-white"
                      : "bg-surface-soft text-ink-muted hover:text-ink"
                  )}
                >
                  {city}
                </button>
              ))}
            </div>
          </div>

          {isLoading ? (
            <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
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
            <div className="mt-8 rounded-2xl border border-danger-border bg-danger-soft p-6 text-sm text-danger">
              <p className="font-semibold">
                Could not load featured restaurants right now.
              </p>
              <button
                type="button"
                onClick={() => refetch()}
                className="mt-3 rounded-lg bg-danger px-3.5 py-1.5 text-xs font-semibold text-white"
              >
                Retry
              </button>
            </div>
          ) : (
            <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {(data?.restaurants ?? []).map((rest) => (
                <Link
                  key={rest.id}
                  to={
                    user
                      ? `/explore?city=${rest.city}&restaurant=${rest.id}`
                      : "/auth"
                  }
                  className="group overflow-hidden rounded-2xl border border-border bg-surface transition-all hover:border-brand-border hover:shadow-soft"
                >
                  <div className="relative aspect-[4/3] w-full overflow-hidden bg-surface-soft">
                    <img
                      src={getCuisineImage(rest.cuisine)}
                      alt={`${rest.name} — ${rest.cuisine}`}
                      loading="lazy"
                      decoding="async"
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                    />
                    <span
                      className={cn(
                        "absolute left-3 top-3 rounded-full px-2.5 py-0.5 text-[11px] font-semibold backdrop-blur-sm",
                        rest.is_open
                          ? "bg-surface/95 text-brand-ink"
                          : "bg-ink/85 text-white"
                      )}
                    >
                      {rest.is_open ? "Open" : "Closed"}
                    </span>
                  </div>
                  <div className="p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="truncate text-base font-bold text-ink group-hover:text-brand transition-colors">
                          {rest.name}
                        </h3>
                        <p className="mt-0.5 text-xs text-ink-muted">
                          {rest.cuisine}
                        </p>
                      </div>
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-brand-soft px-2 py-0.5 text-xs font-semibold text-brand-ink tabular-nums">
                        <Star className="h-3 w-3 fill-current" />
                        {rest.rating.toFixed(1)}
                      </span>
                    </div>
                    <div className="mt-3 flex items-center justify-between border-t border-border pt-2.5 text-xs text-ink-subtle tabular-nums">
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="h-3.5 w-3.5" />
                        {rest.city}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3.5 w-3.5" />
                        {rest.open_hours}
                      </span>
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </section>
      </main>

      <footer className="border-t border-border bg-surface py-10 pb-safe">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-6 px-4 text-sm text-ink-subtle sm:flex-row sm:items-center sm:px-8">
          <div className="flex items-center gap-2 font-semibold text-ink">
            <Utensils className="h-4 w-4 text-brand" />
            Twiggy Genie
          </div>
          <div className="flex flex-wrap items-center gap-5 text-xs font-medium text-ink-muted">
            <Link to={user ? "/explore" : "/auth"} className="hover:text-ink">
              Explore
            </Link>
            <Link to={user ? "/genie" : "/auth"} className="hover:text-ink">
              Genie AI
            </Link>
            <Link to={user ? "/profile" : "/auth"} className="hover:text-ink">
              Developers (MCP)
            </Link>
          </div>
        </div>
      </footer>

      {user && (
        <>
          <CartDrawer />
          <OrderPreviewModal
            preview={activePreview}
            onClose={() => setActivePreview(null)}
            onUpdatedPreview={(next) => setActivePreview(next)}
            onOrderPlaced={(order) => {
              setActivePreview(null);
              setCart(null);
              announce(`Order ${order.orderId} placed.`);
              navigate(`/orders?order=${order.orderId}`);
            }}
          />
        </>
      )}
    </div>
  );
}
