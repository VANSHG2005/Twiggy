import React, { useEffect, useState } from "react";
import { NavLink, useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Compass,
  LogOut,
  MapPin,
  MessageSquareText,
  Package,
  Search,
  ShoppingBag,
  User,
  Users,
  Utensils,
  WifiOff,
} from "lucide-react";
import { api } from "../lib/api";
import { useAppStore } from "../lib/store";
import { CITIES, type City, type OrderDTO } from "../lib/types";
import { cn } from "../lib/utils";
import CartDrawer from "./CartDrawer";
import OrderPreviewModal from "./OrderPreviewModal";

const DESKTOP_NAV = [
  { to: "/explore", label: "Explore", icon: Compass },
  { to: "/genie", label: "Genie", icon: MessageSquareText },
  { to: "/orders", label: "Orders", icon: Package },
  { to: "/groups", label: "Groups", icon: Users },
];

const MOBILE_BOTTOM_NAV = [
  { to: "/explore", label: "Explore", icon: Compass },
  { to: "/genie", label: "Genie", icon: MessageSquareText },
  { to: "/orders", label: "Orders", icon: Package },
  { to: "/profile", label: "Account", icon: User },
];

export default function AppShell({ children }: { children: React.ReactNode }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const {
    user,
    selectedCity,
    setSelectedCity,
    cart,
    setCart,
    setCartDrawerOpen,
    activePreview,
    setActivePreview,
    clearSession,
    liveAnnouncement,
    announce,
  } = useAppStore();

  const [isOffline, setIsOffline] = useState(
    typeof navigator !== "undefined" ? !navigator.onLine : false
  );

  useEffect(() => {
    const onOffline = () => setIsOffline(true);
    const onOnline = () => setIsOffline(false);
    window.addEventListener("offline", onOffline);
    window.addEventListener("online", onOnline);
    return () => {
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("online", onOnline);
    };
  }, []);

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

  const handleGlobalOrderPlaced = (order: OrderDTO) => {
    setActivePreview(null);
    setCart(null);
    queryClient.invalidateQueries({ queryKey: ["cart"] });
    queryClient.invalidateQueries({ queryKey: ["orders"] });
    announce(`Order ${order.orderId} placed successfully.`);
    navigate(`/orders?order=${order.orderId}`);
  };

  return (
    <div className="flex min-h-dvh flex-col bg-canvas text-ink">
      <a href="#main-content" className="skip-link">
        Skip to content
      </a>

      {/* Screen-reader live region for cart & checkout announcements */}
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {liveAnnouncement}
      </div>

      {isOffline && (
        <div
          role="status"
          className="flex items-center justify-center gap-2 bg-ink px-4 py-2 text-xs font-medium text-canvas"
        >
          <WifiOff className="h-3.5 w-3.5" />
          You appear to be offline. Live updates and ordering require an internet connection.
        </div>
      )}

      {/* Compact single-row header */}
      <header className="sticky top-0 z-40 border-b border-border bg-surface/95 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-[1440px] items-center justify-between gap-2 px-3 sm:gap-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5 sm:gap-3.5">
            <NavLink
              to="/"
              className="flex shrink-0 items-center gap-2 rounded-lg"
              aria-label="Twiggy Genie home"
            >
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-brand text-white">
                <Utensils className="h-3.5 w-3.5" />
              </span>
              <span className="hidden text-[15px] font-bold tracking-tight sm:inline">
                Twiggy <span className="text-brand">Genie</span>
              </span>
            </NavLink>

            <label className="relative inline-flex items-center text-xs text-ink-muted">
              <MapPin className="pointer-events-none absolute left-2 h-3.5 w-3.5 text-brand" />
              <span className="sr-only">Delivery city</span>
              <select
                value={selectedCity}
                onChange={(e) => setSelectedCity(e.target.value as City)}
                className="max-w-[120px] cursor-pointer rounded-full border border-border bg-canvas py-1.5 pl-7 pr-2 text-xs font-semibold text-ink hover:border-brand-border sm:max-w-none sm:pr-3"
              >
                {CITIES.map((city) => (
                  <option key={city} value={city}>
                    {city}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {/* Primary nav (desktop) */}
          <nav
            aria-label="Primary"
            className="hidden items-center gap-1 lg:flex"
          >
            {DESKTOP_NAV.map(({ to, label, icon: Icon }) => (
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

          {/* Right controls */}
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={() => navigate("/explore")}
              aria-label="Search restaurants"
              className="rounded-full p-2 text-ink-muted hover:bg-surface-soft hover:text-ink md:hidden"
            >
              <Search className="h-4 w-4" />
            </button>

            <NavLink
              to="/profile"
              aria-label="Account and dietary preferences"
              className={({ isActive }) =>
                cn(
                  "hidden items-center gap-1.5 rounded-full px-2.5 py-1.5 text-xs font-medium transition-colors sm:inline-flex",
                  isActive
                    ? "bg-brand-soft text-brand-ink"
                    : "text-ink-muted hover:bg-surface-soft hover:text-ink"
                )
              }
            >
              <User className="h-4 w-4" />
              <span className="hidden max-w-[100px] truncate xl:inline">
                {user?.name?.split(" ")[0] ?? "Account"}
              </span>
            </NavLink>

            <button
              type="button"
              onClick={() => setCartDrawerOpen(true)}
              aria-label={`Open cart, ${cart?.itemCount ?? 0} items`}
              className="inline-flex items-center gap-1.5 rounded-full border border-border bg-canvas px-3 py-1.5 text-xs font-semibold text-ink transition-colors hover:border-brand-border hover:bg-brand-soft"
            >
              <ShoppingBag className="h-3.5 w-3.5 text-brand" />
              <span className="font-mono tabular-nums">
                {cart?.itemCount ?? 0}
              </span>
            </button>

            <button
              type="button"
              onClick={handleLogout}
              aria-label="Log out"
              title="Log out"
              className="rounded-full p-2 text-ink-muted transition-colors hover:bg-surface-soft hover:text-danger"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      <main id="main-content" className="flex-1 bottom-nav-spacer lg:pb-0">
        {children}
      </main>

      {/* Mobile bottom navigation bar with safe-area padding */}
      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-surface/95 backdrop-blur-md pb-safe lg:hidden"
      >
        <div className="mx-auto grid max-w-lg grid-cols-4 px-2 pt-1">
          {MOBILE_BOTTOM_NAV.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                cn(
                  "flex flex-col items-center gap-0.5 rounded-xl py-1.5 text-[11px] font-medium transition-colors",
                  isActive
                    ? "text-brand-ink"
                    : "text-ink-subtle hover:text-ink"
                )
              }
            >
              {({ isActive }) => (
                <>
                  <span
                    className={cn(
                      "rounded-full px-3 py-0.5 transition-colors",
                      isActive && "bg-brand-soft text-brand"
                    )}
                  >
                    <Icon className="h-4 w-4" />
                  </span>
                  <span>{label}</span>
                </>
              )}
            </NavLink>
          ))}
        </div>
      </nav>

      {/* Shared Cart Drawer & Order Preview Modal available on EVERY authenticated page */}
      <CartDrawer />
      <OrderPreviewModal
        preview={activePreview}
        onClose={() => setActivePreview(null)}
        onUpdatedPreview={(next) => setActivePreview(next)}
        onOrderPlaced={handleGlobalOrderPlaced}
      />
    </div>
  );
}
