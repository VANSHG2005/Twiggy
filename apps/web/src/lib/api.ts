import { useAppStore } from "./store";
import type {
  AuthUser,
  CartDTO,
  ChatMessage,
  ConversationSummary,
  Diet,
  DishWithSafety,
  GroupOrderDTO,
  OrderDTO,
  OrderPreviewDTO,
  RestaurantDTO,
  SearchRestaurantMatch,
  ToolTraceEvent,
  City,
} from "./types";

const API_BASE = (import.meta.env.VITE_API_URL ?? "").replace(/\/$/, "");

export class ApiClientError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

async function apiFetch<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const token = useAppStore.getState().token;
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(options.headers as Record<string, string>),
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`${API_BASE}${path}`, { ...options, headers });
  const text = await res.text();
  let json: Record<string, unknown> = {};
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    json = {};
  }

  if (!res.ok) {
    const errObj = json.error as
      | { code?: string; message?: string; details?: unknown }
      | undefined;
    if (res.status === 401 && !path.includes("/auth/login")) {
      useAppStore.getState().clearSession();
    }
    throw new ApiClientError(
      res.status,
      errObj?.code ?? "REQUEST_FAILED",
      errObj?.message ?? `Request failed (${res.status})`,
      errObj?.details
    );
  }

  return json as T;
}

export const api = {
  // Auth
  signup: (body: {
    name: string;
    email: string;
    password: string;
    city: City;
    diet: Diet;
    allergens: string[];
    defaultBudget: number;
    address?: string;
    phone?: string;
  }) =>
    apiFetch<{ user: AuthUser; token: string }>("/api/auth/signup", {
      method: "POST",
      body: JSON.stringify(body),
    }),

  login: (body: { email: string; password: string }) =>
    apiFetch<{ user: AuthUser; token: string }>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify(body),
    }),

  me: () => apiFetch<{ user: AuthUser }>("/api/auth/me"),

  updateProfile: (body: Partial<AuthUser>) =>
    apiFetch<{ user: AuthUser }>("/api/auth/profile", {
      method: "PUT",
      body: JSON.stringify(body),
    }),

  createDemoToken: (body: {
    diet: Diet;
    allergens: string[];
    city: City;
    budget: number;
  }) =>
    apiFetch<{ token: string }>("/api/eval/token", {
      method: "POST",
      body: JSON.stringify(body),
    }),

  // Restaurants
  featuredRestaurants: (city?: City, limit = 9) =>
    apiFetch<{ restaurants: RestaurantDTO[] }>(
      `/api/restaurants/featured?limit=${limit}${city ? `&city=${encodeURIComponent(city)}` : ""}`
    ),

  searchRestaurants: (params: Record<string, string | number | boolean | undefined>) => {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== "") qs.set(k, String(v));
    }
    return apiFetch<{
      results: SearchRestaurantMatch[];
      totalRestaurants: number;
      excludedByGuardrails: number;
    }>(`/api/restaurants/search?${qs.toString()}`);
  },

  getMenu: (restaurantId: string) =>
    apiFetch<{
      restaurant: RestaurantDTO;
      availability: { isOpen: boolean; openHours: string; distanceKm: number };
      deliveryFeeInr: number;
      totalDishes: number;
      compatibleDishes: number;
      dishes: DishWithSafety[];
    }>(`/api/restaurants/${encodeURIComponent(restaurantId)}/menu`),

  // Cart
  getCart: () => apiFetch<CartDTO>("/api/cart"),

  addToCart: (body: {
    dishId: string;
    quantity?: number;
    replaceCart?: boolean;
  }) =>
    apiFetch<CartDTO>("/api/cart/items", {
      method: "POST",
      body: JSON.stringify(body),
    }),

  updateCartItem: (itemId: string, quantity: number) =>
    apiFetch<CartDTO>(`/api/cart/items/${encodeURIComponent(itemId)}`, {
      method: "PUT",
      body: JSON.stringify({ quantity }),
    }),

  removeCartItem: (itemId: string) =>
    apiFetch<CartDTO>(`/api/cart/items/${encodeURIComponent(itemId)}`, {
      method: "DELETE",
    }),

  clearCart: () => apiFetch<CartDTO>("/api/cart", { method: "DELETE" }),

  // Orders
  previewOrder: (body: { deliveryAddress?: string; acknowledgeHighValue?: boolean } = {}) =>
    apiFetch<OrderPreviewDTO>("/api/orders/preview", {
      method: "POST",
      body: JSON.stringify(body),
    }),

  acknowledgeHighValue: (confirmationId: string) =>
    apiFetch<OrderPreviewDTO>(
      `/api/orders/preview/${encodeURIComponent(confirmationId)}/acknowledge-high-value`,
      { method: "POST" }
    ),

  placeOrder: (confirmationId: string, highValueConfirmed = false) =>
    apiFetch<OrderDTO>("/api/orders", {
      method: "POST",
      body: JSON.stringify({ confirmationId, highValueConfirmed }),
    }),

  listOrders: () => apiFetch<{ orders: OrderDTO[] }>("/api/orders"),

  trackOrder: (orderId: string) =>
    apiFetch<{
      orderId: string;
      status: OrderDTO["status"];
      restaurantId: string;
      restaurantName: string;
      etaMinutes: number;
      eta: OrderDTO["eta"];
      total: number;
      deliveryAddress: string;
      items: OrderDTO["items"];
      statusHistory: OrderDTO["statusHistory"];
      canCancel: boolean;
    }>(`/api/orders/${encodeURIComponent(orderId)}/track`),

  cancelOrder: (orderId: string, reason?: string) =>
    apiFetch<OrderDTO>(`/api/orders/${encodeURIComponent(orderId)}/cancel`, {
      method: "POST",
      body: JSON.stringify({ reason }),
    }),

  // Preferences (Bonus G2)
  getPreferences: () =>
    apiFetch<{
      usuals: Array<{
        restaurantId: string;
        restaurantName: string;
        restaurantCity: string;
        dishId: string;
        dishName: string;
        orderCount: number;
        lastOrderedAt: string;
        price: number;
        spiceLevel: number;
        label: string;
      }>;
      contextualHint: string;
      totalPastOrders: number;
    }>("/api/preferences"),

  // Group Orders (Bonus)
  listGroups: () => apiFetch<{ groups: GroupOrderDTO[] }>("/api/groups"),
  createGroup: (body: { title: string; restaurantId: string; deliveryAddress?: string }) =>
    apiFetch<{ group: GroupOrderDTO }>("/api/groups", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  getGroup: (codeOrId: string) =>
    apiFetch<{ group: GroupOrderDTO }>(`/api/groups/${encodeURIComponent(codeOrId)}`),
  addGroupItem: (codeOrId: string, body: { dishId: string; quantity: number }) =>
    apiFetch<{ group: GroupOrderDTO }>(
      `/api/groups/${encodeURIComponent(codeOrId)}/items`,
      { method: "POST", body: JSON.stringify(body) }
    ),
  previewGroup: (codeOrId: string, acknowledgeHighValue = false) =>
    apiFetch<OrderPreviewDTO>(
      `/api/groups/${encodeURIComponent(codeOrId)}/preview`,
      { method: "POST", body: JSON.stringify({ acknowledgeHighValue }) }
    ),
  placeGroup: (codeOrId: string, confirmationId: string) =>
    apiFetch<{ order: OrderDTO }>(
      `/api/groups/${encodeURIComponent(codeOrId)}/place`,
      { method: "POST", body: JSON.stringify({ confirmationId }) }
    ),

  // Genie
  genieStatus: () =>
    apiFetch<{ provider: string; mcpBacked: boolean; streaming: boolean }>(
      "/api/genie/status"
    ),

  listConversations: () =>
    apiFetch<{ conversations: ConversationSummary[] }>(
      "/api/genie/conversations"
    ),

  getConversation: (id: string) =>
    apiFetch<{
      conversation: {
        conversationId: string;
        title: string;
        messages: ChatMessage[];
      };
    }>(`/api/genie/conversations/${encodeURIComponent(id)}`),

  deleteConversation: (id: string) =>
    apiFetch<{ ok: boolean }>(`/api/genie/conversations/${encodeURIComponent(id)}`, {
      method: "DELETE",
    }),
};

/**
 * SSE stream helper for POST /api/genie/chat/stream (uses Bearer header so
 * tokens never appear in URLs or server logs).
 */
export async function streamGenieChat(params: {
  conversationId?: string | null;
  message: string;
  onEvent: (event: string, data: Record<string, unknown>) => void;
}): Promise<void> {
  const token = useAppStore.getState().token;
  const res = await fetch(`${API_BASE}/api/genie/chat/stream`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({
      conversationId: params.conversationId ?? undefined,
      message: params.message,
    }),
  });

  if (!res.ok || !res.body) {
    throw new ApiClientError(res.status, "STREAM_FAILED", "Could not connect to Genie stream");
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const blocks = buffer.split("\n\n");
    buffer = blocks.pop() ?? "";

    for (const block of blocks) {
      const lines = block.split("\n");
      let eventName = "message";
      let dataStr = "";
      for (const line of lines) {
        if (line.startsWith("event:")) eventName = line.slice(6).trim();
        else if (line.startsWith("data:")) dataStr += line.slice(5).trim();
      }
      if (!dataStr) continue;
      try {
        params.onEvent(eventName, JSON.parse(dataStr) as Record<string, unknown>);
      } catch {
        // Ignore malformed frame
      }
    }
  }
}

/**
 * SSE live order status stream using Bearer Authorization header.
 */
export async function subscribeOrderEvents(
  orderId: string,
  onStatus: (order: OrderDTO) => void,
  signal: AbortSignal
): Promise<void> {
  const token = useAppStore.getState().token;
  const res = await fetch(
    `${API_BASE}/api/orders/${encodeURIComponent(orderId)}/events`,
    {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      signal,
    }
  );
  if (!res.ok || !res.body) return;

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const blocks = buffer.split("\n\n");
    buffer = blocks.pop() ?? "";
    for (const block of blocks) {
      const lines = block.split("\n");
      let eventName = "";
      let dataStr = "";
      for (const line of lines) {
        if (line.startsWith("event:")) eventName = line.slice(6).trim();
        else if (line.startsWith("data:")) dataStr += line.slice(5).trim();
      }
      if (eventName === "status" && dataStr) {
        try {
          onStatus(JSON.parse(dataStr) as OrderDTO);
        } catch {
          // ignore
        }
      }
    }
  }
}

export type { ToolTraceEvent };
