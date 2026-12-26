import React, { useState } from "react";
import { NavLink, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  Compass,
  LogOut,
  Menu,
  MessageSquareText,
  Package,
  ShoppingBag,
  User,
  Users,
  Utensils,
  X,
} from "lucide-react";
import { api } from "../lib/api";
import { useAppStore } from "../lib/store";
import { cn, formatDietLabel } from "../lib/utils";

const NAV_ITEMS = [
  { to: "/genie", label: "Genie Chat", icon: MessageSquareText },
  { to: "/explore", label: "Explore", icon: Compass },
  { to: "/orders", label: "Orders", icon: Package },
  { to: "/groups", label: "Group Orders", icon: Users },
  { to: "/profile", label: "Profile", icon: User },
];

export default function AppShell({ children }: { children: React.ReactNode }) {
  const navigate = useNavigate();
  const { user, cart, clearSession, setCart } = useAppStore();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Keep global cart badge fresh
  useQuery({
    queryKey: ["cart"],
    queryFn: async () => {
      const c = await api.getCart();
      setCart(c);
      return c;
    },
    enabled: Boolean(user),
  });

  const handleLogout = () => {
    clearSession();
    navigate("/");
  };

  return (
    <div className="flex min-h-screen flex-col bg-canvas text-ink">
      {/* Compact top navigation bar for non-chat pages and mobile */}
      <header className="sticky top-0 z-40 flex h-14 items-center justify-between border-b border-border bg-surface/95 px-4 backdrop-blur-md sm:px-6">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            className="rounded-lg p-1.5 text-ink-muted hover:bg-surface-soft lg:hidden"
            aria-label="Toggle navigation"
          >
            {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
          <NavLink to="/genie" className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-brand text-white">
              <Utensils className="h-3.5 w-3.5" />
            </span>
            <span className="text-[15px] font-bold tracking-tight">
              Twiggy <span className="text-brand">Genie</span>
            </span>
          </NavLink>
        </div>

        <nav className="hidden items-center gap-1 lg:flex">
          {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                cn(
                  "inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors",
                  isActive
                    ? "bg-brand-soft text-brand-ink"
                    : "text-ink-muted hover:bg-surface-soft hover:text-ink"
                )
              }
            >
              <Icon className="h-4 w-4" />
              {label}
            </NavLink>
          ))}
        </nav>

        <div className="flex items-center gap-2.5">
          {user && (
            <span className="hidden rounded-full bg-surface-soft px-2.5 py-1 text-xs font-medium text-ink-muted sm:inline-flex">
              {user.city} · {formatDietLabel(user.diet)}
            </span>
          )}
          <NavLink
            to="/genie"
            className="inline-flex items-center gap-1.5 rounded-full border border-border bg-canvas px-3 py-1.5 text-xs font-semibold text-ink hover:border-brand-border"
            title="Live cart"
          >
            <ShoppingBag className="h-3.5 w-3.5 text-brand" />
            <span className="font-mono tabular-nums">{cart?.itemCount ?? 0}</span>
          </NavLink>
          <button
            type="button"
            onClick={handleLogout}
            className="rounded-full p-1.5 text-ink-muted hover:bg-surface-soft hover:text-danger transition-colors"
            title="Log out"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* Mobile slide-down nav */}
      {mobileMenuOpen && (
        <div className="border-b border-border bg-surface px-4 py-3 lg:hidden">
          <nav className="flex flex-col gap-1">
            {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
              <NavLink
                key={to}
                to={to}
                onClick={() => setMobileMenuOpen(false)}
                className={({ isActive }) =>
                  cn(
                    "inline-flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium",
                    isActive
                      ? "bg-brand-soft text-brand-ink"
                      : "text-ink-muted hover:bg-surface-soft"
                  )
                }
              >
                <Icon className="h-4 w-4" />
                {label}
              </NavLink>
            ))}
          </nav>
        </div>
      )}

      <main className="flex-1">{children}</main>
    </div>
  );
}
