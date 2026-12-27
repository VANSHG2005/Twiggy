import React, { useState } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { ArrowLeft, Loader2, ShieldCheck, Sparkles, Utensils } from "lucide-react";
import { api, ApiClientError } from "../lib/api";
import { useAppStore } from "../lib/store";
import {
  ALLERGEN_OPTIONS,
  CITIES,
  type City,
  type Diet,
} from "../lib/types";
import { cn, formatDietLabel } from "../lib/utils";

export default function AuthPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { setSession } = useAppStore();
  const redirectTo =
    (location.state as { from?: string } | null)?.from || "/genie";

  const [mode, setMode] = useState<"login" | "signup">(
    searchParams.get("mode") === "signup" ? "signup" : "login"
  );
  const [loading, setLoading] = useState(false);
  const [demoLoading, setDemoLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [city, setCity] = useState<City>("Bengaluru");
  const [diet, setDiet] = useState<Diet>("veg");
  const [allergens, setAllergens] = useState<string[]>(["peanut"]);
  const [budget, setBudget] = useState(400);
  const [address, setAddress] = useState("");

  const toggleAllergen = (id: string) => {
    setAllergens((prev) =>
      prev.includes(id) ? prev.filter((a) => a !== id) : [...prev, id]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      if (mode === "login") {
        const res = await api.login({ email, password });
        setSession(res.token, res.user);
      } else {
        const res = await api.signup({
          name,
          email,
          password,
          city,
          diet,
          allergens,
          defaultBudget: Number(budget) || 500,
          ...(address.trim() ? { address: address.trim() } : {}),
        });
        setSession(res.token, res.user);
      }
      navigate(redirectTo, { replace: true });
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : "Something went wrong. Please check your details and try again."
      );
    } finally {
      setLoading(false);
    }
  };

  const handleInstantDemo = async () => {
    setError(null);
    setDemoLoading(true);
    try {
      const { token } = await api.createDemoToken({
        diet,
        allergens,
        city,
        budget: Number(budget) || 500,
      });
      // Temporarily store token to fetch hydrated user profile
      useAppStore.getState().setSession(token, {
        id: "pending",
        name: `Guest (${city})`,
        email: "demo@twiggy.local",
        address: "",
        city,
        latitude: 12.9716,
        longitude: 77.5946,
        diet,
        allergens,
        defaultBudget: budget,
      });
      const { user } = await api.me();
      setSession(token, user);
      navigate(redirectTo, { replace: true });
    } catch (err) {
      useAppStore.getState().clearSession();
      setError(
        err instanceof ApiClientError
          ? err.message
          : "Could not start demo session."
      );
    } finally {
      setDemoLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-canvas px-5 py-8 sm:px-8">
      <div className="mx-auto max-w-5xl">
        <div className="flex items-center justify-between">
          <Link
            to="/"
            className="inline-flex items-center gap-2 text-sm font-medium text-ink-muted hover:text-ink transition-colors"
          >
            <ArrowLeft className="h-4 w-4" />
            Back
          </Link>
          <div className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-brand text-white">
              <Utensils className="h-3.5 w-3.5" />
            </span>
            <span className="font-bold text-ink">
              Twiggy <span className="text-brand">Genie</span>
            </span>
          </div>
        </div>

        <div className="mt-10 grid gap-10 lg:grid-cols-12">
          {/* Left column: form */}
          <div className="rounded-3xl border border-border bg-surface p-6 shadow-soft sm:p-8 lg:col-span-7">
            <div className="flex gap-2 rounded-xl bg-surface-soft p-1">
              <button
                type="button"
                onClick={() => {
                  setMode("login");
                  setError(null);
                }}
                className={cn(
                  "flex-1 rounded-lg py-2 text-sm font-semibold transition-all",
                  mode === "login"
                    ? "bg-surface text-ink shadow-sm"
                    : "text-ink-muted hover:text-ink"
                )}
              >
                Log in
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode("signup");
                  setError(null);
                }}
                className={cn(
                  "flex-1 rounded-lg py-2 text-sm font-semibold transition-all",
                  mode === "signup"
                    ? "bg-surface text-ink shadow-sm"
                    : "text-ink-muted hover:text-ink"
                )}
              >
                Create account
              </button>
            </div>

            <h1 className="mt-6 text-2xl font-bold tracking-tight text-ink">
              {mode === "login"
                ? "Welcome back to Genie"
                : "Set your dining & safety profile"}
            </h1>
            <p className="mt-1 text-sm text-ink-muted">
              Your diet and allergen settings are enforced on every cart and MCP request.
            </p>

            {error && (
              <div className="mt-4 rounded-xl border border-danger-border bg-danger-soft px-4 py-3 text-sm text-danger">
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-6 space-y-4">
              {mode === "signup" && (
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-ink-muted">
                    Full name
                  </label>
                  <input
                    required
                    minLength={2}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Rohan Verma"
                    className="w-full rounded-xl border border-border bg-canvas px-3.5 py-2.5 text-sm text-ink focus:border-brand focus:outline-none"
                  />
                </div>
              )}

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-ink-muted">
                  Email address
                </label>
                <input
                  required
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full rounded-xl border border-border bg-canvas px-3.5 py-2.5 text-sm text-ink focus:border-brand focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-ink-muted">
                  Password
                </label>
                <input
                  required
                  type="password"
                  minLength={mode === "signup" ? 8 : 1}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={
                    mode === "signup" ? "At least 8 characters" : "Enter password"
                  }
                  className="w-full rounded-xl border border-border bg-canvas px-3.5 py-2.5 text-sm text-ink focus:border-brand focus:outline-none"
                />
              </div>

              {mode === "signup" && (
                <>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label className="mb-1.5 block text-xs font-semibold text-ink-muted">
                        City
                      </label>
                      <select
                        value={city}
                        onChange={(e) => setCity(e.target.value as City)}
                        className="w-full rounded-xl border border-border bg-canvas px-3.5 py-2.5 text-sm text-ink focus:border-brand focus:outline-none"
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
                        min={100}
                        max={20000}
                        value={budget}
                        onChange={(e) => setBudget(Number(e.target.value))}
                        className="w-full rounded-xl border border-border bg-canvas px-3.5 py-2.5 text-sm font-mono tabular-nums text-ink focus:border-brand focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-ink-muted">
                      Delivery address (optional)
                    </label>
                    <input
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      placeholder="12th Main, Indiranagar, Bengaluru"
                      className="w-full rounded-xl border border-border bg-canvas px-3.5 py-2.5 text-sm text-ink focus:border-brand focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-ink-muted">
                      Dietary preference
                    </label>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                      {(["veg", "jain", "eggetarian", "nonveg"] as Diet[]).map(
                        (d) => (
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
                        )
                      )}
                    </div>
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-ink-muted">
                      Allergens to block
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
                            {active ? `No ${a.label}` : a.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </>
              )}

              <button
                type="submit"
                disabled={loading}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-brand py-3 text-sm font-semibold text-white transition-colors hover:bg-brand-hover disabled:opacity-60"
              >
                {loading && <Loader2 className="h-4 w-4 animate-spin" />}
                {mode === "login" ? "Log in" : "Create account & open Genie"}
              </button>
            </form>
          </div>

          {/* Right column: instant isolated session via /api/eval/token */}
          <div className="flex flex-col justify-between rounded-3xl border border-brand-border bg-brand-soft p-6 sm:p-8 lg:col-span-5">
            <div>
              <span className="inline-flex h-10 w-10 items-center justify-center rounded-2xl bg-brand text-white">
                <Sparkles className="h-5 w-5" />
              </span>
              <h2 className="mt-5 text-xl font-bold tracking-tight text-brand-ink">
                Try an instant isolated session
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-brand-ink/80">
                Launches a real JWT-authenticated sandbox user via{" "}
                <code className="rounded bg-white/70 px-1.5 py-0.5 font-mono text-xs">
                  POST /api/eval/token
                </code>{" "}
                with full MCP access, guardrails, and order tracking.
              </p>

              <div className="mt-5 space-y-3 text-sm">
                <div>
                  <span className="text-xs font-semibold text-brand-ink/80">
                    Quick city
                  </span>
                  <select
                    value={city}
                    onChange={(e) => setCity(e.target.value as City)}
                    className="mt-1 w-full rounded-xl border border-brand-border bg-white px-3 py-2 text-sm text-ink"
                  >
                    {CITIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <span className="text-xs font-semibold text-brand-ink/80">
                    Quick diet
                  </span>
                  <div className="mt-1 grid grid-cols-2 gap-1.5">
                    {(["veg", "jain", "eggetarian", "nonveg"] as Diet[]).map(
                      (d) => (
                        <button
                          key={d}
                          type="button"
                          onClick={() => setDiet(d)}
                          className={cn(
                            "rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors",
                            diet === d
                              ? "border-brand bg-brand text-white"
                              : "border-brand-border bg-white text-brand-ink hover:bg-white/70"
                          )}
                        >
                          {formatDietLabel(d)}
                        </button>
                      )
                    )}
                  </div>
                </div>
              </div>
            </div>

            <div className="mt-6 space-y-3">
              <button
                type="button"
                disabled={demoLoading}
                onClick={handleInstantDemo}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-brand py-3 text-sm font-semibold text-white transition-colors hover:bg-brand-hover disabled:opacity-60"
              >
                {demoLoading && <Loader2 className="h-4 w-4 animate-spin" />}
                Launch instant session
              </button>
              <div className="flex items-center gap-2 text-xs text-brand-ink/80">
                <ShieldCheck className="h-4 w-4 shrink-0" />
                <span>
                  Enforces {formatDietLabel(diet)} ·{" "}
                  {allergens.length ? `blocks ${allergens.join(", ")}` : "no allergens set"}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
