import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { AuthUser, CartDTO, OrderPreviewDTO } from "./types";

interface AppState {
  token: string | null;
  user: AuthUser | null;
  cart: CartDTO | null;
  activePreview: OrderPreviewDTO | null;
  activeConversationId: string | null;
  pendingPrompt: string | null;
  setSession: (token: string, user: AuthUser) => void;
  setUser: (user: AuthUser) => void;
  clearSession: () => void;
  setCart: (cart: CartDTO | null) => void;
  setActivePreview: (preview: OrderPreviewDTO | null) => void;
  setActiveConversationId: (id: string | null) => void;
  setPendingPrompt: (prompt: string | null) => void;
}

export const useAppStore = create<AppState>()(
  persist(
    (set) => ({
      token: null,
      user: null,
      cart: null,
      activePreview: null,
      activeConversationId: null,
      pendingPrompt: null,
      setSession: (token, user) => set({ token, user }),
      setUser: (user) => set({ user }),
      clearSession: () =>
        set({
          token: null,
          user: null,
          cart: null,
          activePreview: null,
          activeConversationId: null,
        }),
      setCart: (cart) => set({ cart }),
      setActivePreview: (activePreview) => set({ activePreview }),
      setActiveConversationId: (activeConversationId) =>
        set({ activeConversationId }),
      setPendingPrompt: (pendingPrompt) => set({ pendingPrompt }),
    }),
    {
      name: "twiggy-genie-session",
      partialize: (state) => ({
        token: state.token,
        user: state.user,
      }),
    }
  )
);
