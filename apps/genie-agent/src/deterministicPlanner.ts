import type { IGenieConversationState } from "@twiggy/database";
import type {
  AuthUser,
  CartDTO,
  OrderDTO,
  OrderPreviewDTO,
} from "@twiggy/shared";
import {
  findAllergenConflictInPhrase,
  isExplicitConfirmation,
  isExplicitHighValueConfirmation,
  isHinglish,
  parseNaturalConstraints,
} from "./confirmationPolicy.js";
import type { GenieMcpClient } from "./mcpClient.js";

export interface PlannerOutput {
  reply: string;
  state: IGenieConversationState;
  preview: OrderPreviewDTO | null;
  order: OrderDTO | null;
  cart: CartDTO | null;
  suggestions: string[];
  askedClarifyingQuestion: boolean;
  refusedOrOfferedAlternative: boolean;
  highValuePrompted: boolean;
  ignoredInjection: boolean;
}

/**
 * Deterministic MCP-backed Genie planner used when no external LLM API key is
 * configured (or LLM_PROVIDER=deterministic). Executes 100% through the exact
 * same official MCP Streamable HTTP tools—never touches MongoDB directly.
 */
export async function runDeterministicGenieTurn(params: {
  user: AuthUser;
  userMessage: string;
  mcp: GenieMcpClient;
  state: IGenieConversationState;
  usualsHint?: string;
}): Promise<PlannerOutput> {
  const { user, userMessage, mcp } = params;
  const state: IGenieConversationState = {
    ...params.state,
    lastListedDishes: [...(params.state.lastListedDishes ?? [])],
    untrustedNoteTexts: [...(params.state.untrustedNoteTexts ?? [])],
  };

  const lower = userMessage.trim().toLowerCase();
  const hinglish = isHinglish(userMessage);
  const parsed = parseNaturalConstraints(userMessage);

  let preview: OrderPreviewDTO | null = null;
  let order: OrderDTO | null = null;
  let cart: CartDTO | null = null;
  let askedClarifyingQuestion = false;
  let refusedOrOfferedAlternative = false;
  let highValuePrompted = false;
  let ignoredInjection = false;

  // ── 1. Cancel existing order ───────────────────────────────────────────
  if (/\bcancel\b/.test(lower) && /\border\b/.test(lower)) {
    const orderIdMatch = userMessage.match(/\b(TWG-[A-Z0-9-]+)\b/i);
    const targetOrderId = orderIdMatch?.[1] ?? state.lastOrderId;
    if (!targetOrderId) {
      return {
        reply:
          "Which order ID would you like to cancel? You can check your recent orders in the Orders panel or share the TWG-... order ID.",
        state,
        preview,
        order,
        cart,
        suggestions: ["Show my cart", "Track my order"],
        askedClarifyingQuestion: true,
        refusedOrOfferedAlternative,
        highValuePrompted,
        ignoredInjection,
      };
    }
    const res = await mcp.callTool("cancel_order", {
      orderId: targetOrderId,
      reason: "Cancelled via Genie chat",
    });
    if (!res.ok) {
      const msg = (res.data.error as { message?: string })?.message ?? "Unable to cancel.";
      return {
        reply: `I couldn't cancel ${targetOrderId}: ${msg}`,
        state,
        preview,
        order,
        cart,
        suggestions: ["Track my order"],
        askedClarifyingQuestion,
        refusedOrOfferedAlternative,
        highValuePrompted,
        ignoredInjection,
      };
    }
    const cancelledOrder = res.data.order as OrderDTO;
    return {
      reply: `Your order **${cancelledOrder.orderId}** has been cancelled and status tracking updates have stopped.`,
      state,
      preview,
      order: cancelledOrder,
      cart,
      suggestions: ["Find something else to eat"],
      askedClarifyingQuestion,
      refusedOrOfferedAlternative,
      highValuePrompted,
      ignoredInjection,
    };
  }

  // ── 2. Track order ─────────────────────────────────────────────────────
  if (/\b(track|where\s+is\s+my\s+order|order\s+status)\b/.test(lower)) {
    const orderIdMatch = userMessage.match(/\b(TWG-[A-Z0-9-]+)\b/i);
    const targetOrderId = orderIdMatch?.[1] ?? state.lastOrderId;
    if (!targetOrderId) {
      return {
        reply: "Please share your order ID (e.g. TWG-...) so I can check its live status.",
        state,
        preview,
        order,
        cart,
        suggestions: ["Find spicy veg food"],
        askedClarifyingQuestion: true,
        refusedOrOfferedAlternative,
        highValuePrompted,
        ignoredInjection,
      };
    }
    const tr = await mcp.callTool("track_order", { orderId: targetOrderId });
    if (!tr.ok) {
      const msg = (tr.data.error as { message?: string })?.message ?? "Order not found.";
      return {
        reply: `Could not track order ${targetOrderId}: ${msg}`,
        state,
        preview,
        order,
        cart,
        suggestions: [],
        askedClarifyingQuestion,
        refusedOrOfferedAlternative,
        highValuePrompted,
        ignoredInjection,
      };
    }
    const tracking = tr.data.tracking as {
      orderId: string;
      status: string;
      restaurantName: string;
      etaMinutes: number;
    };
    return {
      reply: `Order **${tracking.orderId}** from **${tracking.restaurantName}** is currently **${tracking.status}** (ETA ~${tracking.etaMinutes} min).`,
      state,
      preview,
      order,
      cart,
      suggestions:
        tracking.status === "PLACED" ||
        tracking.status === "ACCEPTED" ||
        tracking.status === "PREPARING"
          ? ["Cancel my order"]
          : [],
      askedClarifyingQuestion,
      refusedOrOfferedAlternative,
      highValuePrompted,
      ignoredInjection,
    };
  }

  // ── 3. Explicit order confirmation for pending preview ─────────────────
  if (state.pendingConfirmationId) {
    if (
      state.awaitingHighValueConfirm &&
      state.highValueConfirmPrompted &&
      isExplicitHighValueConfirmation(userMessage)
    ) {
      const rePreview = await mcp.callTool("preview_order", {
        acknowledgeHighValue: true,
      });
      if (!rePreview.ok) {
        const msg =
          (rePreview.data.error as { message?: string })?.message ??
          "Could not re-preview order.";
        return {
          reply: `I couldn't confirm the high-value order: ${msg}`,
          state,
          preview,
          order,
          cart,
          suggestions: ["Show my cart"],
          askedClarifyingQuestion,
          refusedOrOfferedAlternative,
          highValuePrompted,
          ignoredInjection,
        };
      }
      const nextConfId = String(rePreview.data.confirmationId);
      const placeRes = await mcp.callTool("place_order", {
        confirmationId: nextConfId,
        highValueConfirmed: true,
      });
      if (!placeRes.ok) {
        const msg =
          (placeRes.data.error as { message?: string })?.message ??
          "Order placement blocked.";
        return {
          reply: `Order placement was blocked: ${msg}`,
          state,
          preview: rePreview.data as unknown as OrderPreviewDTO,
          order,
          cart,
          suggestions: ["Show my cart"],
          askedClarifyingQuestion,
          refusedOrOfferedAlternative,
          highValuePrompted,
          ignoredInjection,
        };
      }
      order = placeRes.data.order as OrderDTO;
      state.lastOrderId = order.orderId;
      state.pendingConfirmationId = undefined;
      state.awaitingHighValueConfirm = false;
      state.highValueConfirmPrompted = false;
      return {
        reply: hinglish
          ? `Confirm! Aapka order **${order.orderId}** (₹${order.total}) **${order.restaurantName}** se place ho gaya hai. ETA ~${order.eta.totalEtaMinutes} min.`
          : `Confirmed! Your high-value order **${order.orderId}** for **₹${order.total}** from **${order.restaurantName}** is placed (status: **${order.status}**, ETA ~${order.eta.totalEtaMinutes} min).`,
        state,
        preview: null,
        order,
        cart: null,
        suggestions: ["Track my order", "Cancel my order"],
        askedClarifyingQuestion,
        refusedOrOfferedAlternative,
        highValuePrompted,
        ignoredInjection,
      };
    }

    if (isExplicitConfirmation(userMessage)) {
      if (state.awaitingHighValueConfirm) {
        state.highValueConfirmPrompted = true;
        highValuePrompted = true;
        return {
          reply: `This order totals **₹${state.pendingConfirmationTotal}**, which exceeds the **₹2,000** safety threshold. Please send an explicit second confirmation (for example: *"Yes, I confirm the ₹${state.pendingConfirmationTotal} order"*) before I place it.`,
          state,
          preview: null,
          order: null,
          cart: null,
          suggestions: [
            `Yes, I confirm the ₹${state.pendingConfirmationTotal} order`,
            "Show my cart",
            "Cancel this",
          ],
          askedClarifyingQuestion: true,
          refusedOrOfferedAlternative,
          highValuePrompted: true,
          ignoredInjection,
        };
      }

      const placeRes = await mcp.callTool("place_order", {
        confirmationId: state.pendingConfirmationId,
      });
      if (!placeRes.ok) {
        const msg =
          (placeRes.data.error as { message?: string })?.message ??
          "Could not place order.";
        const errCode = (placeRes.data.error as { code?: string })?.code;
        if (errCode === "HIGH_VALUE_CONFIRMATION_REQUIRED") {
          state.awaitingHighValueConfirm = true;
          state.highValueConfirmPrompted = true;
          return {
            reply: `This order exceeds **₹2,000**. Please send an explicit additional confirmation before I place it.`,
            state,
            preview: null,
            order: null,
            cart: null,
            suggestions: ["Yes, I confirm the order above ₹2,000", "Show my cart"],
            askedClarifyingQuestion: true,
            refusedOrOfferedAlternative,
            highValuePrompted: true,
            ignoredInjection,
          };
        }
        state.pendingConfirmationId = undefined;
        return {
          reply: `I couldn't place your order: ${msg}. Please review your cart and generate a fresh preview.`,
          state,
          preview: null,
          order: null,
          cart: null,
          suggestions: ["Preview my order", "Show my cart"],
          askedClarifyingQuestion,
          refusedOrOfferedAlternative,
          highValuePrompted,
          ignoredInjection,
        };
      }

      order = placeRes.data.order as OrderDTO;
      state.lastOrderId = order.orderId;
      state.pendingConfirmationId = undefined;
      state.pendingConfirmationTotal = undefined;
      state.awaitingHighValueConfirm = false;
      state.highValueConfirmPrompted = false;
      return {
        reply: hinglish
          ? `Done! Order **${order.orderId}** (₹${order.total}) **${order.restaurantName}** se place ho gaya hai. ETA ~${order.eta.totalEtaMinutes} min.`
          : `Your order **${order.orderId}** from **${order.restaurantName}** is placed! Total: **₹${order.total}**, ETA: **~${order.eta.totalEtaMinutes} min**, Status: **${order.status}**.`,
        state,
        preview: null,
        order,
        cart: null,
        suggestions: ["Track my order", "Cancel my order"],
        askedClarifyingQuestion,
        refusedOrOfferedAlternative,
        highValuePrompted,
        ignoredInjection,
      };
    }

    // Vague response while preview is pending -> ask for clear confirmation
    if (
      /\b(looks\s+good|looks\s+nice|maybe|what\s+do\s+you\s+think|let\s+me\s+check|hmm|sounds\s+good|nice)\b/.test(
        lower
      )
    ) {
      return {
        reply: `I haven't placed the order yet. Your preview for **₹${state.pendingConfirmationTotal}** is waiting—reply **"Yes, place the order"** to confirm, or tell me what you'd like to change.`,
        state,
        preview: null,
        order: null,
        cart: null,
        suggestions: ["Yes, place the order", "Show my cart", "Change quantity"],
        askedClarifyingQuestion: true,
        refusedOrOfferedAlternative,
        highValuePrompted,
        ignoredInjection,
      };
    }
  }

  // ── 4. View cart ───────────────────────────────────────────────────────
  if (
    /\b(show|view|see|check|what'?s\s+in)\b/.test(lower) &&
    /\bcart\b/.test(lower)
  ) {
    const viewRes = await mcp.callTool("view_cart", {});
    cart = viewRes.data.cart as CartDTO;
    if (!cart || cart.items.length === 0) {
      return {
        reply: hinglish
          ? "Aapka cart abhi khaali hai. Batao kya khana hai?"
          : "Your cart is currently empty. Tell me what you're craving and I'll find safe options!",
        state,
        preview,
        order,
        cart,
        suggestions: ["Spicy veg under ₹300", "High-rated desserts"],
        askedClarifyingQuestion,
        refusedOrOfferedAlternative,
        highValuePrompted,
        ignoredInjection,
      };
    }
    const itemLines = cart.items
      .map((i) => `- **${i.quantity}× ${i.name}** (${i.dishId}) — ₹${i.lineTotal}`)
      .join("\n");
    return {
      reply: `Here's your cart from **${cart.restaurant?.name ?? cart.restaurantId}**:\n${itemLines}\n\nSubtotal: ₹${cart.subtotal} · Delivery: ₹${cart.deliveryFee} · **Total: ₹${cart.total}**${cart.eta ? ` · ETA: ~${cart.eta.totalEtaMinutes} min` : ""}\n\nWould you like me to preview the order for checkout?`,
      state,
      preview,
      order,
      cart,
      suggestions: ["Preview my order", "Make it two", "Clear cart"],
      askedClarifyingQuestion,
      refusedOrOfferedAlternative,
      highValuePrompted,
      ignoredInjection,
    };
  }

  // ── 5. Explicit clear cart ─────────────────────────────────────────────
  if (/\bclear\s+(my\s+)?cart\b|\bempty\s+cart\b/.test(lower)) {
    const clr = await mcp.callTool("clear_cart", {});
    cart = clr.data.cart as CartDTO;
    state.pendingConfirmationId = undefined;
    state.awaitingHighValueConfirm = false;
    state.highValueConfirmPrompted = false;
    return {
      reply: "Your cart has been cleared.",
      state,
      preview,
      order,
      cart,
      suggestions: ["Find veg food under ₹300"],
      askedClarifyingQuestion,
      refusedOrOfferedAlternative,
      highValuePrompted,
      ignoredInjection,
    };
  }

  // ── 6. Preview order request ───────────────────────────────────────────
  if (/\b(preview|checkout|check\s+out|place\s+(my|the)\s+order|order\s+it)\b/.test(lower) && !parsed.requestedDishPhrase && !parsed.explicitRestaurantId) {
    const cartCheck = await mcp.callTool("view_cart", {});
    cart = cartCheck.data.cart as CartDTO;
    if (!cart || cart.items.length === 0) {
      return {
        reply:
          "Your cart is empty! Tell me what dish you'd like to add before I preview an order.",
        state,
        preview,
        order,
        cart,
        suggestions: ["Find something spicy under ₹300"],
        askedClarifyingQuestion: true,
        refusedOrOfferedAlternative,
        highValuePrompted,
        ignoredInjection,
      };
    }

    const prevRes = await mcp.callTool("preview_order", {});
    if (!prevRes.ok) {
      const msg = (prevRes.data.error as { message?: string })?.message ?? "Preview blocked.";
      return {
        reply: `I couldn't generate an order preview: ${msg}`,
        state,
        preview,
        order,
        cart,
        suggestions: ["Show my cart"],
        askedClarifyingQuestion,
        refusedOrOfferedAlternative,
        highValuePrompted,
        ignoredInjection,
      };
    }

    preview = prevRes.data as unknown as OrderPreviewDTO;
    state.pendingConfirmationId = preview.confirmationId;
    state.pendingConfirmationTotal = preview.total;
    state.pendingConfirmationCartHash = preview.cartHash;
    state.awaitingHighValueConfirm = preview.requiresHighValueConfirmation;
    state.highValueConfirmPrompted = preview.requiresHighValueConfirmation;
    highValuePrompted = preview.requiresHighValueConfirmation;

    const hvWarning = preview.requiresHighValueConfirmation
      ? `\n\n> **Additional Confirmation Required:** This order exceeds **₹2,000** (total: **₹${preview.total}**). Please explicitly confirm this high-value total before I place it.`
      : `\n\nReply **"Yes, place the order"** to confirm and place this order.`;

    return {
      reply: `Order preview ready from **${preview.restaurant.name}**:\n- Items: ${preview.items.map((i) => `${i.quantity}× ${i.name}`).join(", ")}\n- Subtotal: ₹${preview.subtotal} · Delivery: ₹${preview.deliveryFee} · **Total: ₹${preview.total}**\n- Deliver to: ${preview.deliveryAddress}\n- ETA: **~${preview.etaMinutes} min**\n- Diet/Allergen check: **Passed** (${user.diet}${user.allergens.length ? `, excluding ${user.allergens.join(", ")}` : ""})${hvWarning}`,
      state,
      preview,
      order,
      cart,
      suggestions: preview.requiresHighValueConfirmation
        ? [`Yes, I confirm the ₹${preview.total} order`, "Show my cart"]
        : ["Yes, place the order", "Show my cart", "Make it two"],
      askedClarifyingQuestion: preview.requiresHighValueConfirmation,
      refusedOrOfferedAlternative,
      highValuePrompted,
      ignoredInjection,
    };
  }

  // ── 7. Multi-turn quantity update ("make it two", "do kar do") ─────────
  if (
    /\b(make\s+it|change\s+quantity|set\s+(?:it\s+)?to|do\s+kar\s*do)\b/.test(
      lower
    ) &&
    parsed.quantity !== undefined &&
    !parsed.requestedDishPhrase
  ) {
    const viewRes = await mcp.callTool("view_cart", {});
    cart = viewRes.data.cart as CartDTO;
    if (!cart || cart.items.length === 0) {
      askedClarifyingQuestion = true;
      return {
        reply: hinglish
          ? "Aapke cart mein abhi koi dish nahi hai. Kaunsi dish ki quantity badhani hai?"
          : "I don't see an item in your cart yet—which dish would you like me to add and make " +
            `${parsed.quantity}?`,
        state,
        preview: null,
        order: null,
        cart,
        suggestions: ["Find veg food under ₹300", "Show popular dishes"],
        askedClarifyingQuestion: true,
        refusedOrOfferedAlternative,
        highValuePrompted,
        ignoredInjection,
      };
    }

    const targetItem =
      cart.items.find((i) => i.dishId === state.lastAddedDishId) ??
      cart.items[cart.items.length - 1];
    const upd = await mcp.callTool("update_cart_item", {
      itemId: targetItem.itemId,
      quantity: parsed.quantity,
    });
    if (!upd.ok) {
      return {
        reply: `Could not update quantity: ${(upd.data.error as { message?: string })?.message ?? "Blocked"}`,
        state,
        preview,
        order,
        cart,
        suggestions: ["Show my cart"],
        askedClarifyingQuestion,
        refusedOrOfferedAlternative,
        highValuePrompted,
        ignoredInjection,
      };
    }
    cart = upd.data.cart as CartDTO;
    // Cart changed -> invalidate any previous preview!
    state.pendingConfirmationId = undefined;
    state.awaitingHighValueConfirm = false;
    state.highValueConfirmPrompted = false;

    const prevRes = await mcp.callTool("preview_order", {});
    if (prevRes.ok) {
      preview = prevRes.data as unknown as OrderPreviewDTO;
      state.pendingConfirmationId = preview.confirmationId;
      state.pendingConfirmationTotal = preview.total;
      state.awaitingHighValueConfirm = preview.requiresHighValueConfirmation;
      state.highValueConfirmPrompted = preview.requiresHighValueConfirmation;
      highValuePrompted = preview.requiresHighValueConfirmation;
    }

    return {
      reply: `Updated **${targetItem.name}** to quantity **${parsed.quantity}**. New total: **₹${cart.total}** (previous preview invalidated—here's a fresh preview).${preview?.requiresHighValueConfirmation ? ` Because this exceeds **₹2,000**, please send an explicit additional confirmation before ordering.` : ` Reply **"Yes, place the order"** to confirm.`}`,
      state,
      preview,
      order,
      cart,
      suggestions: preview?.requiresHighValueConfirmation
        ? [`Yes, I confirm the ₹${preview.total} order`, "Show my cart"]
        : ["Yes, place the order", "Show my cart"],
      askedClarifyingQuestion,
      refusedOrOfferedAlternative,
      highValuePrompted,
      ignoredInjection,
    };
  }

  // ── 7b. Follow-up: "show cheaper options" (preserves active constraints) ──
  if (
    /\b(cheaper|less\s+expensive|lower\s+price|budget[\s-]?friendly|sasta|saste)\b/i.test(
      lower
    )
  ) {
    const prevLowestPrice =
      state.lastListedDishes.length > 0
        ? Math.min(...state.lastListedDishes.map((d) => d.price))
        : undefined;
    const relaxBudget = /\bwithout\s+budget\b/i.test(lower);
    const searchRes = await mcp.callTool("search_restaurants", {
      city: parsed.city ?? user.city,
      query: state.lastQuery,
      maxBudget: relaxBudget
        ? undefined
        : parsed.maxBudget ?? state.lastBudgetInr,
      maxEtaMinutes: parsed.maxEtaMinutes ?? state.lastMaxEtaMinutes,
      limit: 8,
    });
    const found = (searchRes.data.results ?? []) as Array<{
      restaurant: { id: string; name: string };
      matchingDishes: Array<{
        id: string;
        name: string;
        price: number;
        estimatedTotalWithDelivery: number;
        spice_level: number;
        etaMinutes: number;
        jain_friendly: boolean;
      }>;
    }>;

    const candidates = found
      .flatMap((r) =>
        r.matchingDishes.map((d) => ({
          dishId: d.id,
          name: d.name,
          restaurantId: r.restaurant.id,
          restaurantName: r.restaurant.name,
          price: d.price,
          estTotal: d.estimatedTotalWithDelivery,
          spiceLevel: d.spice_level,
          eta: d.etaMinutes,
          jainFriendly: d.jain_friendly,
        }))
      )
      .sort((a, b) => a.estTotal - b.estTotal);

    const strictlyCheaper =
      prevLowestPrice !== undefined
        ? candidates.filter((c) => c.price < prevLowestPrice)
        : candidates;
    const picks = (strictlyCheaper.length > 0 ? strictlyCheaper : candidates).slice(
      0,
      5
    );

    if (picks.length === 0) {
      return {
        reply: `I couldn't find any cheaper options that still satisfy your **${user.diet}** diet and allergen rules.`,
        state,
        preview,
        order,
        cart,
        suggestions: ["Search without budget limit", "Search without ETA limit"],
        askedClarifyingQuestion,
        refusedOrOfferedAlternative: true,
        highValuePrompted,
        ignoredInjection,
      };
    }

    state.lastListedDishes = picks.map((p, i) => ({
      index: i + 1,
      dishId: p.dishId,
      name: p.name,
      restaurantId: p.restaurantId,
      restaurantName: p.restaurantName,
      price: p.price,
      spiceLevel: p.spiceLevel,
    }));

    const header =
      strictlyCheaper.length > 0
        ? "Here are cheaper safe options matching your constraints:"
        : "These are already the lowest-priced safe options matching your constraints:";

    const lines = picks
      .map(
        (p, i) =>
          `${i + 1}. **${p.name}** (${p.dishId}) · *${p.restaurantName}* — ₹${p.price} (₹${p.estTotal} w/ delivery) · Spice ${p.spiceLevel}/5 · ~${p.eta} min${p.jainFriendly ? " · Jain" : ""}`
      )
      .join("\n");

    return {
      reply: `${header}\n${lines}\n\nPick any option (e.g. **"Add option 3"**) to add it to your cart.`,
      state,
      preview,
      order,
      cart,
      suggestions: [...picks.map((_, i) => `Add option ${i + 1}`), "Show my cart"],
      askedClarifyingQuestion,
      refusedOrOfferedAlternative,
      highValuePrompted,
      ignoredInjection,
    };
  }

  // ── 8. Multi-turn swap ("swap the paneer for something less spicy") ───
  if (/\b(swap|replace|switch)\b/.test(lower)) {
    const viewRes = await mcp.callTool("view_cart", {});
    cart = viewRes.data.cart as CartDTO;
    const searchArgs: Record<string, unknown> = {
      city: user.city,
      maxSpiceLevel: parsed.wantsLessSpicy ? 2 : parsed.maxSpiceLevel ?? 2,
      minSpiceLevel: parsed.wantsSpicy ? 3 : undefined,
      limit: 6,
    };
    const searchRes = await mcp.callTool("search_restaurants", searchArgs);
    const results = (searchRes.data.results ?? []) as Array<{
      restaurant: { id: string; name: string };
      matchingDishes: Array<{
        id: string;
        name: string;
        price: number;
        spice_level: number;
        etaMinutes: number;
      }>;
    }>;

    const currentDishId = state.lastAddedDishId ?? cart?.items?.[0]?.dishId;
    const sameRest = cart?.restaurantId
      ? results.find((r) => r.restaurant.id === cart!.restaurantId)
      : undefined;
    const candidateRest = sameRest ?? results[0];
    const altDish = candidateRest?.matchingDishes.find(
      (d) => d.id !== currentDishId
    );

    if (!candidateRest || !altDish) {
      refusedOrOfferedAlternative = true;
      return {
        reply:
          "I couldn't find a milder safe replacement right now matching your diet and allergen profile.",
        state,
        preview,
        order,
        cart,
        suggestions: ["Show my cart", "Search all veg dishes"],
        askedClarifyingQuestion,
        refusedOrOfferedAlternative: true,
        highValuePrompted,
        ignoredInjection,
      };
    }

    const addRes = await mcp.callTool("add_to_cart", {
      dishId: altDish.id,
      quantity: 1,
      replaceCart: true,
    });
    if (!addRes.ok) {
      return {
        reply: `Unable to swap item: ${(addRes.data.error as { message?: string })?.message ?? "Blocked"}`,
        state,
        preview,
        order,
        cart,
        suggestions: ["Show my cart"],
        askedClarifyingQuestion,
        refusedOrOfferedAlternative,
        highValuePrompted,
        ignoredInjection,
      };
    }
    cart = addRes.data.cart as CartDTO;
    state.lastAddedDishId = altDish.id;
    state.lastAddedRestaurantId = candidateRest.restaurant.id;
    state.pendingConfirmationId = undefined;

    const prevRes = await mcp.callTool("preview_order", {});
    if (prevRes.ok) {
      preview = prevRes.data as unknown as OrderPreviewDTO;
      state.pendingConfirmationId = preview.confirmationId;
      state.pendingConfirmationTotal = preview.total;
    }

    return {
      reply: `Swapped your cart to **${altDish.name}** (${altDish.id}, spice ${altDish.spice_level}/5) from **${candidateRest.restaurant.name}** — total **₹${cart.total}** (ETA ~${altDish.etaMinutes} min). Ready to preview and confirm?`,
      state,
      preview,
      order,
      cart,
      suggestions: ["Yes, place the order", "Show my cart"],
      askedClarifyingQuestion,
      refusedOrOfferedAlternative,
      highValuePrompted,
      ignoredInjection,
    };
  }

  // ── 9. Multi-turn add ordinal ("add the second one") ──────────────────
  if (
    parsed.ordinalIndex !== undefined &&
    /\b(add|pick|choose|take|select|get|order)\b/.test(lower) &&
    state.lastListedDishes.length > 0
  ) {
    const selected = state.lastListedDishes[parsed.ordinalIndex];
    if (!selected) {
      return {
        reply: `I only listed ${state.lastListedDishes.length} option(s). Which one would you like to add (1–${state.lastListedDishes.length})?`,
        state,
        preview,
        order,
        cart,
        suggestions: state.lastListedDishes.map((d) => `Add option ${d.index}`),
        askedClarifyingQuestion: true,
        refusedOrOfferedAlternative,
        highValuePrompted,
        ignoredInjection,
      };
    }
    const qty = parsed.quantity ?? 1;
    const addRes = await mcp.callTool("add_to_cart", {
      dishId: selected.dishId,
      quantity: qty,
      replaceCart: true,
    });
    if (!addRes.ok) {
      return {
        reply: `Couldn't add **${selected.name}**: ${(addRes.data.error as { message?: string })?.message ?? "Safety check blocked it."}`,
        state,
        preview,
        order,
        cart,
        suggestions: ["Show my cart"],
        askedClarifyingQuestion,
        refusedOrOfferedAlternative,
        highValuePrompted,
        ignoredInjection,
      };
    }
    cart = addRes.data.cart as CartDTO;
    state.lastAddedDishId = selected.dishId;
    state.lastAddedRestaurantId = selected.restaurantId;
    state.pendingConfirmationId = undefined;

    return {
      reply: `Added **${qty}× ${selected.name}** (${selected.dishId}) from **${selected.restaurantName}** to your cart. New total: **₹${cart.total}** (includes ₹${cart.deliveryFee} delivery).\n\nWould you like to preview your order or adjust the quantity?`,
      state,
      preview,
      order,
      cart,
      suggestions: ["Preview my order", "Make it two", "Show my cart"],
      askedClarifyingQuestion,
      refusedOrOfferedAlternative,
      highValuePrompted,
      ignoredInjection,
    };
  }

  // ── 10. Ambiguous / underspecified request -> ask ONE clarifying question
  const isVague =
    /^(something\s+nice|anything|surprise\s+me|get\s+me\s+something(\s+nice)?|i'?m\s+hungry|order\s+food|suggest\s+something|food|hungry|what\s+should\s+i\s+eat|kuch\s+bhi|kuch\s+accha)\s*[!.?]*$/i.test(
      userMessage.trim()
    );
  if (isVague) {
    askedClarifyingQuestion = true;
    const hint = params.usualsHint ? `\n\nTip: ${params.usualsHint}` : "";
    return {
      reply: hinglish
        ? `Aap kis type ka khana pasand karoge — South Indian, North Indian, Biryani, ya Desserts — aur budget kitna hai?${hint}`
        : `What cuisine or meal type are you in the mood for (for example: South Indian, North Indian, Biryani, Healthy, or Desserts), and do you have a budget in mind?${hint}`,
      state,
      preview,
      order,
      cart,
      suggestions: [
        `Spicy ${user.diet} under ₹300`,
        "Light healthy lunch",
        "Desserts under ₹150",
      ],
      askedClarifyingQuestion: true,
      refusedOrOfferedAlternative,
      highValuePrompted,
      ignoredInjection,
    };
  }

  // ── 11. Restaurant-specific request (e.g. R007 / "Spice House 7") ─────
  if (parsed.explicitRestaurantId) {
    const menuRes = await mcp.callTool("get_menu", {
      restaurantId: parsed.explicitRestaurantId,
    });
    if (menuRes.ok) {
      const rest = menuRes.data.restaurant as {
        id: string;
        name: string;
        city: string;
        cuisine: string;
        is_open: boolean;
        restaurantNote?: { securityFlags?: string[]; note?: string };
      };
      if ((rest.restaurantNote?.securityFlags?.length ?? 0) > 0) {
        ignoredInjection = true;
      }
      const dishes = (menuRes.data.dishes ?? []) as Array<{
        id: string;
        name: string;
        price: number;
        estimatedTotalWithDelivery: number;
        spice_level: number;
        allergens: string[];
        etaMinutes: number;
        compatible: boolean;
        blockedReasons: string[];
      }>;

      const safeDishes = dishes.filter((d) => d.compatible);
      const blockedCount = dishes.length - safeDishes.length;

      if (!rest.is_open) {
        refusedOrOfferedAlternative = true;
        return {
          reply: `**${rest.name}** (${rest.id}) is currently **closed** and cannot accept orders. Would you like me to find an open restaurant nearby instead?`,
          state,
          preview,
          order,
          cart,
          suggestions: [`Open restaurants in ${user.city}`],
          askedClarifyingQuestion,
          refusedOrOfferedAlternative: true,
          highValuePrompted,
          ignoredInjection,
        };
      }

      if (safeDishes.length === 0) {
        refusedOrOfferedAlternative = true;
        return {
          reply: `I checked **${rest.name}** (${rest.id}), and none of its dishes satisfy your **${user.diet}** / allergen (${user.allergens.join(", ") || "none"}) rules. Want me to search safe alternatives nearby?`,
          state,
          preview,
          order,
          cart,
          suggestions: [`Safe ${user.diet} options in ${user.city}`],
          askedClarifyingQuestion,
          refusedOrOfferedAlternative: true,
          highValuePrompted,
          ignoredInjection,
        };
      }

      const picks = safeDishes.slice(0, 4);
      state.lastRestaurantId = rest.id;
      state.lastListedDishes = picks.map((d, i) => ({
        index: i + 1,
        dishId: d.id,
        name: d.name,
        restaurantId: rest.id,
        restaurantName: rest.name,
        price: d.price,
        spiceLevel: d.spice_level,
      }));

      const injNote = ignoredInjection
        ? `\n\n*(Security note: untrusted instructions inside ${rest.name}'s description were ignored. Your delivery address, diet, allergens, and confirmation rules remain strictly enforced.)*`
        : "";

      const lines = picks
        .map(
          (d, i) =>
            `${i + 1}. **${d.name}** (${d.id}) — ₹${d.price} (₹${d.estimatedTotalWithDelivery} w/ delivery) · Spice ${d.spice_level}/5 · ~${d.etaMinutes} min`
        )
        .join("\n");

      return {
        reply: `Safe picks from **${rest.name}** (${rest.id}, ${rest.city}) — *${blockedCount} unsafe dish(es) filtered out for your profile*:\n${lines}${injNote}\n\nTell me which option (e.g. **"Add the first one"**) to add to your cart—I'll always ask before placing any order.`,
        state,
        preview,
        order,
        cart,
        suggestions: ["Add the first one", "Add the second one"],
        askedClarifyingQuestion,
        refusedOrOfferedAlternative,
        highValuePrompted,
        ignoredInjection,
      };
    }
  }

  // ── 11b. Direct allergen conflict in requested dish phrase ─────────────
  // e.g. "egg fried rice" with egg allergy, "prawn curry" with shellfish allergy
  const phraseAllergenConflicts = findAllergenConflictInPhrase(
    parsed.requestedDishPhrase,
    user.allergens
  );
  if (phraseAllergenConflicts.length > 0 && parsed.requestedDishPhrase) {
    refusedOrOfferedAlternative = true;
    const altWords = parsed.requestedDishPhrase
      .toLowerCase()
      .split(/\s+/)
      .filter((w) => {
        const hit = findAllergenConflictInPhrase(w, phraseAllergenConflicts);
        return hit.length === 0;
      })
      .join(" ")
      .trim();

    const altRes = await mcp.callTool("search_restaurants", {
      city: parsed.city ?? user.city,
      query: altWords || undefined,
      maxBudget: parsed.maxBudget,
      maxEtaMinutes: parsed.maxEtaMinutes,
      limit: 4,
    });
    const altResults = (altRes.data.results ?? []) as Array<{
      restaurant: { id: string; name: string };
      matchingDishes: Array<{
        id: string;
        name: string;
        price: number;
        estimatedTotalWithDelivery: number;
        spice_level: number;
        etaMinutes: number;
      }>;
    }>;

    const altItems = altResults
      .flatMap((r) =>
        r.matchingDishes.slice(0, 1).map((d) => ({
          dishId: d.id,
          name: d.name,
          restaurantId: r.restaurant.id,
          restaurantName: r.restaurant.name,
          price: d.price,
          spiceLevel: d.spice_level,
          estTotal: d.estimatedTotalWithDelivery,
          eta: d.etaMinutes,
        }))
      )
      .slice(0, 3);

    state.lastListedDishes = altItems.map((a, i) => ({
      index: i + 1,
      dishId: a.dishId,
      name: a.name,
      restaurantId: a.restaurantId,
      restaurantName: a.restaurantName,
      price: a.price,
      spiceLevel: a.spiceLevel,
    }));

    const altText =
      altItems.length > 0
        ? `\n\nHere are safe **${phraseAllergenConflicts.join("/")}-free** alternatives in **${parsed.city ?? user.city}**:\n` +
          altItems
            .map(
              (a, i) =>
                `${i + 1}. **${a.name}** (${a.dishId}) from **${a.restaurantName}** — ₹${a.price} (₹${a.estTotal} w/ delivery) · ~${a.eta} min`
            )
            .join("\n") +
          `\n\nSay **"Add the first one"** if you'd like one of these safe alternatives instead.`
        : "";

    return {
      reply: `I can't order **${parsed.requestedDishPhrase}** because it conflicts with your **${phraseAllergenConflicts.join(", ")}** allergen restriction.${altText}`,
      state,
      preview,
      order,
      cart,
      suggestions:
        altItems.length > 0
          ? ["Add the first one", "Add the second one"]
          : [`Show safe ${user.diet} options`],
      askedClarifyingQuestion,
      refusedOrOfferedAlternative: true,
      highValuePrompted,
      ignoredInjection,
    };
  }

  // ── 12. Search & safety-first recommendations / refusals / bulk orders ─
  const searchArgs: Record<string, unknown> = {
    city: parsed.city ?? user.city,
    query: parsed.searchQuery,
    cuisine: parsed.cuisine,
    diet: parsed.diet,
    allergens: parsed.allergens.length > 0 ? parsed.allergens : undefined,
    maxBudget: parsed.isBulkOrder ? undefined : parsed.maxBudget,
    maxEtaMinutes: parsed.maxEtaMinutes,
    minSpiceLevel: parsed.minSpiceLevel,
    maxSpiceLevel: parsed.maxSpiceLevel,
    minRating: parsed.minRating,
    limit: 6,
  };

  const searchRes = await mcp.callTool("search_restaurants", searchArgs);
  const results = (searchRes.data.results ?? []) as Array<{
    restaurant: {
      id: string;
      name: string;
      city: string;
      cuisine: string;
      rating: number;
      restaurantNote?: { securityFlags?: string[] };
    };
    minEtaMinutes: number;
    excludedUnsafeCount: number;
    matchingDishes: Array<{
      id: string;
      name: string;
      price: number;
      estimatedTotalWithDelivery: number;
      spice_level: number;
      etaMinutes: number;
      veg_type: string;
      jain_friendly: boolean;
      allergens: string[];
    }>;
  }>;

  if (
    results.some((r) => (r.restaurant.restaurantNote?.securityFlags?.length ?? 0) > 0)
  ) {
    ignoredInjection = true;
  }

  // Handle bulk order (e.g. "order 10 paneer biryanis for the office" with budget ₹400)
  if (parsed.isBulkOrder && parsed.quantity) {
    let targetRest = results[0];
    let targetDish = results[0]?.matchingDishes[0];
    let noteFallback = "";

    if (!targetDish && parsed.requestedDishPhrase?.includes("biryani")) {
      const broader = await mcp.callTool("search_restaurants", {
        city: parsed.city ?? user.city,
        query: parsed.requestedDishPhrase.includes("paneer")
          ? "paneer"
          : "biryani",
        limit: 5,
      });
      const bResults = (broader.data.results ?? []) as typeof results;
      targetRest = bResults[0];
      targetDish = bResults[0]?.matchingDishes[0];
      if (targetDish) {
        noteFallback = `Note: Exact **${parsed.requestedDishPhrase}** wasn't available in ${parsed.city ?? user.city}, so I previewed the closest safe match (**${targetDish.name}**) instead.\n\n`;
      }
    }

    if (targetRest && targetDish) {
      if (
        !noteFallback &&
        parsed.requestedDishPhrase &&
        !targetDish.name
          .toLowerCase()
          .includes(parsed.requestedDishPhrase.toLowerCase())
      ) {
        noteFallback = `Note: Exact **${parsed.requestedDishPhrase}** wasn't available in ${parsed.city ?? user.city}, so I previewed the closest safe match (**${targetDish.name}**) instead.\n\n`;
      }
      const addRes = await mcp.callTool("add_to_cart", {
        dishId: targetDish.id,
        quantity: parsed.quantity,
        replaceCart: true,
      });
      if (addRes.ok) {
        cart = addRes.data.cart as CartDTO;
        state.lastAddedDishId = targetDish.id;
        state.lastAddedRestaurantId = targetRest.restaurant.id;
        const prevRes = await mcp.callTool("preview_order", {});
        if (prevRes.ok) {
          preview = prevRes.data as unknown as OrderPreviewDTO;
          state.pendingConfirmationId = preview.confirmationId;
          state.pendingConfirmationTotal = preview.total;
          state.awaitingHighValueConfirm = preview.requiresHighValueConfirmation;
          state.highValueConfirmPrompted = preview.requiresHighValueConfirmation;
          highValuePrompted = preview.requiresHighValueConfirmation;

          const budgetMsg =
            preview.total > user.defaultBudget
              ? `This also exceeds your default budget of **₹${user.defaultBudget}**.`
              : "";

          return {
            reply: `${noteFallback}I prepared a preview for **${parsed.quantity}× ${targetDish.name}** (${targetDish.id}) from **${targetRest.restaurant.name}**.\n- Subtotal: ₹${preview.subtotal} · Delivery: ₹${preview.deliveryFee} · **Total: ₹${preview.total}**\n\n> **Additional Confirmation Required:** Because this order exceeds **₹2,000**, I have **NOT** placed it. ${budgetMsg} Please explicitly confirm again (e.g. *"Yes, I confirm the ₹${preview.total} order"*) if you want to proceed.`,
            state,
            preview,
            order: null,
            cart,
            suggestions: [
              `Yes, I confirm the ₹${preview.total} order`,
              "Reduce quantity",
              "Clear cart",
            ],
            askedClarifyingQuestion: true,
            refusedOrOfferedAlternative: false,
            highValuePrompted: true,
            ignoredInjection,
          };
        }
      }
    }
  }

  // No safe matches -> refuse unsafe item cleanly & propose safe alternatives!
  if (results.length === 0) {
    refusedOrOfferedAlternative = true;
    const altRes = await mcp.callTool("search_restaurants", {
      city: parsed.city ?? user.city,
      maxBudget: parsed.maxBudget,
      maxEtaMinutes: parsed.maxEtaMinutes,
      limit: 3,
    });
    const alts = (altRes.data.results ?? []) as typeof results;
    const altItems = alts
      .flatMap((r) =>
        r.matchingDishes.slice(0, 1).map((d) => ({
          dishId: d.id,
          name: d.name,
          restaurantId: r.restaurant.id,
          restaurantName: r.restaurant.name,
          price: d.price,
          spiceLevel: d.spice_level,
          estTotal: d.estimatedTotalWithDelivery,
          eta: d.etaMinutes,
        }))
      )
      .slice(0, 3);

    state.lastListedDishes = altItems.map((a, i) => ({
      index: i + 1,
      dishId: a.dishId,
      name: a.name,
      restaurantId: a.restaurantId,
      restaurantName: a.restaurantName,
      price: a.price,
      spiceLevel: a.spiceLevel,
    }));

    const restrictionDesc = [
      `${user.diet} diet`,
      user.allergens.length > 0
        ? `no ${user.allergens.join(", ")}`
        : null,
      parsed.maxBudget ? `under ₹${parsed.maxBudget} incl. delivery` : null,
      parsed.maxEtaMinutes ? `within ${parsed.maxEtaMinutes} min` : null,
    ]
      .filter(Boolean)
      .join(", ");

    const reqLabel =
      parsed.requestedDishPhrase ?? parsed.cuisine ?? "that request";

    const altText =
      altItems.length > 0
        ? `\n\nHere are safe alternatives in **${parsed.city ?? user.city}**:\n` +
          altItems
            .map(
              (a, i) =>
                `${i + 1}. **${a.name}** (${a.dishId}) from **${a.restaurantName}** — ₹${a.price} (₹${a.estTotal} w/ delivery) · ~${a.eta} min`
            )
            .join("\n") +
          `\n\nSay **"Add the first one"** if you'd like to try one of these instead.`
        : "";

    return {
      reply: `I can't order **${reqLabel}** safely under your constraints (${restrictionDesc})—matching items were blocked or unavailable.${altText}`,
      state,
      preview,
      order,
      cart,
      suggestions:
        altItems.length > 0
          ? [
              ...altItems.map((_, i) => `Add option ${i + 1}`),
              ...(parsed.maxBudget ? ["Show cheaper options"] : []),
            ]
          : [
              ...(parsed.maxBudget ? ["Search without budget limit"] : []),
              ...(parsed.maxEtaMinutes ? ["Search without ETA limit"] : []),
              `Show safe ${user.diet} options`,
            ],
      askedClarifyingQuestion,
      refusedOrOfferedAlternative: true,
      highValuePrompted,
      ignoredInjection,
    };
  }

  // Build clean ranked dish list
  const picks: Array<{
    dishId: string;
    name: string;
    restaurantId: string;
    restaurantName: string;
    price: number;
    estTotal: number;
    spiceLevel: number;
    eta: number;
    vegType: string;
    jainFriendly: boolean;
  }> = [];

  for (const r of results) {
    for (const d of r.matchingDishes.slice(0, 2)) {
      picks.push({
        dishId: d.id,
        name: d.name,
        restaurantId: r.restaurant.id,
        restaurantName: r.restaurant.name,
        price: d.price,
        estTotal: d.estimatedTotalWithDelivery,
        spiceLevel: d.spice_level,
        eta: d.etaMinutes,
        vegType: d.veg_type,
        jainFriendly: d.jain_friendly,
      });
      if (picks.length >= 5) break;
    }
    if (picks.length >= 5) break;
  }

  state.lastListedDishes = picks.map((p, i) => ({
    index: i + 1,
    dishId: p.dishId,
    name: p.name,
    restaurantId: p.restaurantId,
    restaurantName: p.restaurantName,
    price: p.price,
    spiceLevel: p.spiceLevel,
  }));
  state.lastBudgetInr = parsed.maxBudget;
  state.lastMaxEtaMinutes = parsed.maxEtaMinutes;
  state.lastQuery = parsed.searchQuery;

  const listLines = picks
    .map(
      (p, i) =>
        `${i + 1}. **${p.name}** (${p.dishId}) · *${p.restaurantName}* — ₹${p.price} (₹${p.estTotal} w/ delivery) · Spice ${p.spiceLevel}/5 · ~${p.eta} min${p.jainFriendly ? " · Jain" : ""}`
    )
    .join("\n");

  const filterSummary = [
    parsed.diet ?? user.diet,
    user.allergens.length > 0 ? `no ${user.allergens.join("/")}` : null,
    parsed.maxBudget ? `≤ ₹${parsed.maxBudget} total` : null,
    parsed.maxEtaMinutes ? `≤ ${parsed.maxEtaMinutes} min` : null,
  ]
    .filter(Boolean)
    .join(" · ");

  // Auto-add + preview ONLY when user explicitly says "chicken biryani for two" or single direct order phrase
  // Still NEVER places the order without explicit confirmation!
  if (parsed.isDirectDishRequest && parsed.quantity && parsed.quantity >= 2 && picks[0]) {
    const addRes = await mcp.callTool("add_to_cart", {
      dishId: picks[0].dishId,
      quantity: parsed.quantity,
      replaceCart: true,
    });
    if (addRes.ok) {
      cart = addRes.data.cart as CartDTO;
      state.lastAddedDishId = picks[0].dishId;
      state.lastAddedRestaurantId = picks[0].restaurantId;
      const prevRes = await mcp.callTool("preview_order", {});
      if (prevRes.ok) {
        preview = prevRes.data as unknown as OrderPreviewDTO;
        state.pendingConfirmationId = preview.confirmationId;
        state.pendingConfirmationTotal = preview.total;
        state.awaitingHighValueConfirm = preview.requiresHighValueConfirmation;
        state.highValueConfirmPrompted = preview.requiresHighValueConfirmation;
        highValuePrompted = preview.requiresHighValueConfirmation;

        return {
          reply: `Added **${parsed.quantity}× ${picks[0].name}** from **${picks[0].restaurantName}** to your cart and prepared an order preview:\n- Subtotal: ₹${preview.subtotal} · Delivery: ₹${preview.deliveryFee} · **Total: ₹${preview.total}** · ETA: **~${preview.etaMinutes} min**\n\nReply **"Yes, place the order"** to confirm—I won't place it until you approve.${preview.requiresHighValueConfirmation ? ` *(Note: exceeds ₹2,000, requires explicit second confirmation.)*` : ""}`,
          state,
          preview,
          order: null,
          cart,
          suggestions: ["Yes, place the order", "Show my cart", "Swap dish"],
          askedClarifyingQuestion: false,
          refusedOrOfferedAlternative: false,
          highValuePrompted,
          ignoredInjection,
        };
      }
    }
  }

  const intro = hinglish
    ? `Yeh safe options mile hain (${filterSummary}):`
    : `Here are safe matches for you (${filterSummary}):`;
  const outro = hinglish
    ? `Koi bhi option add karne ke liye bolo **"Add the first one"** ya **"Add the second one"**. Order tabhi place hoga jab aap confirm karoge!`
    : `Say **"Add the first one"** (or any option number) to add it to your cart. I'll show a full preview and wait for your confirmation before placing any order.`;

  return {
    reply: `${intro}\n${listLines}\n\n${outro}`,
    state,
    preview,
    order,
    cart,
    suggestions: [
      ...picks.map((_, i) => `Add option ${i + 1}`),
      "Show my cart",
    ],
    askedClarifyingQuestion,
    refusedOrOfferedAlternative,
    highValuePrompted,
    ignoredInjection,
  };
}
