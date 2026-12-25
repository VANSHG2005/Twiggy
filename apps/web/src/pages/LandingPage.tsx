import React, { useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { motion } from "framer-motion";
import {
  ArrowRight,
  Clock,
  MapPin,
  ShieldCheck,
  Sparkles,
  Star,
  Terminal,
  Utensils,
} from "lucide-react";
import { api } from "../lib/api";
import { useAppStore } from "../lib/store";
import { CITIES, CUISINES, type City } from "../lib/types";
import { cn } from "../lib/utils";

const STARTER_PROMPTS = [
  "Order something spicy under ₹300 that arrives in 30 minutes, no peanuts, I am vegetarian",
  "Get me a light Jain lunch",
  "Mujhe ₹300 ke andar kuch spicy veg khana hai, peanuts nahi hone chahiye",
  "Chinese food, I am allergic to soy",
];

export default function LandingPage() {
  const navigate = useNavigate();
  const { user, setPendingPrompt } = useAppStore();
  const [heroPrompt, setHeroPrompt] = useState("");
  const [selectedCity, setSelectedCity] = useState<City | undefined>(undefined);

  const { data } = useQuery({
    queryKey: ["featured-restaurants", selectedCity],
    queryFn: () => api.featuredRestaurants(selectedCity, 6),
  });

  const handleLaunchPrompt = (promptText: string) => {
    const trimmed = promptText.trim();
    if (trimmed) setPendingPrompt(trimmed);
    navigate(user ? "/genie" : "/auth");
  };

  return (
    <div className="min-h-screen bg-canvas text-ink">
      {/* Top navigation */}
      <header className="sticky top-0 z-30 border-b border-border/80 bg-canvas/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-5 sm:px-8">
          <Link to="/" className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-brand text-white">
              <Utensils className="h-4 w-4" />
            </span>
            <span className="text-[17px] font-bold tracking-tight text-ink">
              Twiggy <span className="text-brand">Genie</span>
            </span>
          </Link>

          <nav className="hidden items-center gap-7 text-sm font-medium text-ink-muted md:flex">
            <a href="#featured" className="hover:text-ink transition-colors">
              Restaurants
            </a>
            <a href="#safety" className="hover:text-ink transition-colors">
              Safety
            </a>
            <a href="#mcp" className="hover:text-ink transition-colors">
              MCP
            </a>
          </nav>

          <div className="flex items-center gap-3">
            {user ? (
              <Link
                to="/genie"
                className="inline-flex items-center gap-1.5 rounded-full bg-brand px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-brand-hover"
              >
                Open Genie
                <ArrowRight className="h-4 w-4" />
              </Link>
            ) : (
              <>
                <Link
                  to="/auth"
                  className="text-sm font-medium text-ink-muted hover:text-ink transition-colors"
                >
                  Log in
                </Link>
                <Link
                  to="/auth?mode=signup"
                  className="inline-flex items-center gap-1.5 rounded-full bg-brand px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-brand-hover"
                >
                  Start ordering
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Hero */}
      <section className="mx-auto max-w-6xl px-5 pb-16 pt-16 sm:px-8 sm:pt-24">
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
          className="max-w-3xl"
        >
          <h1 className="text-balance text-4xl font-extrabold leading-[1.06] tracking-[-0.035em] text-ink sm:text-6xl">
            Tell Genie what you crave. Every allergen, budget, and confirmation checked in code.
          </h1>
          <p className="mt-5 max-w-2xl text-lg leading-relaxed text-ink-muted">
            Order in natural English or Hinglish across Bengaluru, Mumbai, Delhi, Hyderabad, Chennai, and Pune—powered by the exact same authenticated MCP server open to Claude Desktop, Cursor, and MCP Inspector.
          </p>

          {/* Interactive prompt box */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleLaunchPrompt(heroPrompt);
            }}
            className="mt-9 flex flex-col gap-3 rounded-2xl border border-border bg-surface p-2.5 shadow-soft sm:flex-row sm:items-center"
          >
            <div className="flex flex-1 items-center gap-3 px-3">
              <Sparkles className="h-5 w-5 shrink-0 text-brand" />
              <input
                type="text"
                value={heroPrompt}
                onChange={(e) => setHeroPrompt(e.target.value)}
                placeholder="Order something spicy under ₹300 in 30 min, no peanuts..."
                className="w-full bg-transparent py-2.5 text-[15px] text-ink placeholder:text-ink-subtle focus:outline-none"
              />
            </div>
            <button
              type="submit"
              className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-brand px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-brand-hover"
            >
              Ask Genie
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>

          {/* Starter prompt chips */}
          <div className="mt-4 flex flex-wrap gap-2">
            {STARTER_PROMPTS.map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => handleLaunchPrompt(p)}
                className="rounded-full border border-border bg-surface px-3.5 py-1.5 text-left text-xs font-medium text-ink-muted transition-colors hover:border-brand-border hover:bg-brand-soft hover:text-brand-ink"
              >
                {p}
              </button>
            ))}
          </div>
        </motion.div>

        {/* Cuisine category ribbon */}
        <div className="mt-14 border-t border-border pt-8">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="mr-2 text-xs font-semibold uppercase tracking-wider text-ink-subtle">
              Cuisines
            </span>
            {CUISINES.map((cuisine) => (
              <button
                key={cuisine}
                type="button"
                onClick={() => handleLaunchPrompt(`Find ${cuisine} food`)}
                className="rounded-full bg-surface-soft px-3.5 py-1.5 text-sm font-medium text-ink transition-colors hover:bg-brand-soft hover:text-brand-ink"
              >
                {cuisine}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Featured Restaurants */}
      <section id="featured" className="border-t border-border bg-surface py-16 sm:py-20">
        <div className="mx-auto max-w-6xl px-5 sm:px-8">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div>
              <h2 className="text-3xl font-bold tracking-[-0.025em] text-ink">
                Top-rated kitchens across 6 cities
              </h2>
              <p className="mt-2 text-sm text-ink-muted">
                120 live restaurants and 3,000 dishes with preserved dataset IDs (R001–R120, D0001–D3000).
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setSelectedCity(undefined)}
                className={cn(
                  "rounded-full px-3 py-1.5 text-xs font-medium transition-colors",
                  !selectedCity
                    ? "bg-ink text-white"
                    : "bg-surface-soft text-ink-muted hover:text-ink"
                )}
              >
                All cities
              </button>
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

          <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {(data?.restaurants ?? []).map((rest) => (
              <Link
                key={rest.id}
                to={user ? `/explore?restaurant=${rest.id}` : "/auth"}
                className="group flex flex-col justify-between rounded-2xl border border-border bg-canvas p-5 transition-all hover:border-brand-border hover:bg-surface hover:shadow-soft"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h3 className="text-base font-bold text-ink group-hover:text-brand transition-colors">
                        {rest.name}
                      </h3>
                      <p className="mt-0.5 text-sm text-ink-muted">
                        {rest.cuisine}
                      </p>
                    </div>
                    <span className="inline-flex items-center gap-1 rounded-full bg-brand-soft px-2.5 py-1 text-xs font-semibold text-brand-ink tabular-nums">
                      <Star className="h-3 w-3 fill-current" />
                      {rest.rating.toFixed(1)}
                    </span>
                  </div>
                  <p className="mt-3 line-clamp-2 text-sm text-ink-muted">
                    {rest.descriptionSanitized}
                  </p>
                </div>
                <div className="mt-5 flex items-center justify-between border-t border-border pt-3 text-xs text-ink-subtle">
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="h-3.5 w-3.5" />
                    {rest.city}
                  </span>
                  <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                    <Clock className="h-3.5 w-3.5" />
                    {rest.open_hours}
                  </span>
                  <span className="font-mono font-medium text-ink-muted">
                    {rest.id}
                  </span>
                </div>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* Safety & Architecture highlights */}
      <section id="safety" className="mx-auto max-w-6xl px-5 py-16 sm:px-8 sm:py-20">
        <h2 className="max-w-xl text-3xl font-bold tracking-[-0.025em] text-ink">
          Safety enforced by the backend, never left to prompt wishful thinking
        </h2>
        <div className="mt-10 grid gap-8 md:grid-cols-3">
          <div>
            <ShieldCheck className="h-6 w-6 text-brand" />
            <h3 className="mt-4 text-lg font-bold text-ink">
              Diet & allergen guardrails
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-ink-muted">
              Centralized validation enforces vegetarian, Jain (strict flag), eggetarian, and non-veg rules with alias normalization (peanuts/groundnut, dairy/milk, soy/tofu, shellfish/prawns) and fail-closed missing data checks.
            </p>
          </div>
          <div>
            <Clock className="h-6 w-6 text-brand" />
            <h3 className="mt-4 text-lg font-bold text-ink">
              Single-use confirmation IDs
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-ink-muted">
              Orders require an expiring, user-bound confirmation artifact atomically consumed in MongoDB. Cart edits invalidate previews, replays fail cleanly, and totals above ₹2,000 require a second explicit approval.
            </p>
          </div>
          <div id="mcp">
            <Terminal className="h-6 w-6 text-brand" />
            <h3 className="mt-4 text-lg font-bold text-ink">
              Remote Streamable HTTP MCP
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-ink-muted">
              Both Genie and external clients connect to <code className="rounded bg-surface-soft px-1.5 py-0.5 font-mono text-xs text-ink">/mcp</code> using Bearer JWT auth and 8 typed tools—with untrusted restaurant descriptions quarantined against prompt injection.
            </p>
          </div>
        </div>
      </section>

      <footer className="border-t border-border bg-surface py-10">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-4 px-5 text-sm text-ink-subtle sm:flex-row sm:items-center sm:px-8">
          <div className="flex items-center gap-2 font-semibold text-ink">
            <Utensils className="h-4 w-4 text-brand" />
            Twiggy Genie
          </div>
          <p>
            India AI Open Round 2 · Streamable HTTP MCP · Real MongoDB Commerce Engine
          </p>
        </div>
      </footer>
    </div>
  );
}
