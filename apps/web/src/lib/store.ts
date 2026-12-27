import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { AuthUser, CartDTO, City, OrderPreviewDTO } from "./types";

interface AppState {
  token: string | null;
  user: AuthUser | null;
  selectedCity: City;
  cart: CartDTO | null;
  cartDrawerOpen: boolean;
  activePreview: OrderPreviewDTO | null;
  activeConversationId: string | null;
  pendingPrompt: string | null;
  liveAnnouncement: string;
  setSession: (token: string, user: AuthUser) => void;
  setUser: (user: AuthUser) => void;
  setSelectedCity: (city: City) => void;
  clearSession: () => void;
  setCart: (cart: CartDTO | null) => void;
  setCartDrawerOpen: (open: boolean) => void;
  setActivePreview: (preview: OrderPreviewDTO | null) => void;
  setActiveConversationId: (id: string | null) => void;
  setPendingPrompt: (prompt: string | null) => void;
  announce: (message: string) => void;
}

export const useAppStore = create<AppState>()(
  persist(
    (set) => ({
      token: null,
      user: null,
      selectedCity: "Bengaluru",
      cart: null,
      cartDrawerOpen: false,
      activePreview: null,
      activeConversationId: null,
      pendingPrompt: null,
      liveAnnouncement: "",
      setSession: (token, user) =>
        set({ token, user, selectedCity: user.city ?? "Bengaluru" }),
      setUser: (user) => set({ user, selectedCity: user.city ?? "Bengaluru" }),
      setSelectedCity: (selectedCity) => set({ selectedCity }),
      clearSession: () =>
        set({
          token: null,
          user: null,
          cart: null,
          cartDrawerOpen: false,
          activePreview: null,
          activeConversationId: null,
        }),
      setCart: (cart) => set({ cart }),
      setCartDrawerOpen: (cartDrawerOpen) => set({ cartDrawerOpen }),
      setActivePreview: (activePreview) => set({ activePreview }),
      setActiveConversationId: (activeConversationId) =>
        set({ activeConversationId }),
      setPendingPrompt: (pendingPrompt) => set({ pendingPrompt }),
      announce: (liveAnnouncement) => set({ liveAnnouncement }),
    }),
    {
      name: "twiggy-genie-session",
      partialize: (state) => ({
        token: state.token,
        user: state.user,
        selectedCity: state.selectedCity,
      }),
    }
  )
);
