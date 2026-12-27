import React, { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { motion } from "framer-motion";
import {
  ArrowRight,
  Clock,
  Loader2,
  Mic,
  MicOff,
  Minus,
  Plus,
  Send,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Trash2,
  Volume2,
  VolumeX,
} from "lucide-react";
import OrderPreviewModal from "../components/OrderPreviewModal";
import ToolTracePanel from "../components/ToolTracePanel";
import { api, ApiClientError, streamGenieChat } from "../lib/api";
import { useAppStore } from "../lib/store";
import type {
  CartDTO,
  ChatMessage,
  OrderDTO,
  OrderPreviewDTO,
  ToolTraceEvent,
} from "../lib/types";
import {
  cn,
  formatDietLabel,
  formatINR,
  renderInlineMarkdown,
} from "../lib/utils";

const QUICK_PROMPTS = [
  "Order something spicy under ₹300 that arrives in 30 minutes, no peanuts",
  "Get me a light Jain lunch",
  "Show desserts under ₹150",
  "Mujhe ₹300 ke andar kuch spicy veg khana hai",
];

function MessageText({ content }: { content: string }) {
  const lines = content.split("\n");
  return (
    <div className="space-y-1.5 text-[14px] leading-relaxed">
      {lines.map((line, idx) => {
        const trimmed = line.trim();
        if (!trimmed) return <div key={idx} className="h-1" />;
        const isQuote = trimmed.startsWith("> ");
        const cleanLine = isQuote ? trimmed.slice(2) : line;
        const segments = renderInlineMarkdown(cleanLine);
        return (
          <p
            key={idx}
            className={cn(
              isQuote &&
                "rounded-xl border border-spice/30 bg-spice-soft px-3 py-2 text-xs font-medium text-spice"
            )}
          >
            {segments.map((seg, si) =>
              seg.type === "bold" ? (
                <strong key={si} className="font-semibold text-ink">
                  {seg.value}
                </strong>
              ) : seg.type === "italic" ? (
                <em key={si} className="italic text-ink-muted">
                  {seg.value}
                </em>
              ) : (
                <span key={si}>{seg.value}</span>
              )
            )}
          </p>
        );
      })}
    </div>
  );
}

export default function GeniePage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const {
    user,
    cart,
    setCart,
    activePreview,
    setActivePreview,
    activeConversationId,
    setActiveConversationId,
    pendingPrompt,
    setPendingPrompt,
  } = useAppStore();

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [liveTraces, setLiveTraces] = useState<ToolTraceEvent[]>([]);
  const [liveDelta, setLiveDelta] = useState("");
  const [cartOpenMobile, setCartOpenMobile] = useState(false);
  const [cartError, setCartError] = useState<string | null>(null);
  const [previewBusy, setPreviewBusy] = useState(false);
  const [listening, setListening] = useState(false);
  const [voiceOutput, setVoiceOutput] = useState(false);

  const endRef = useRef<HTMLDivElement>(null);
  const recognitionRef = useRef<any>(null);
  const inFlightRef = useRef(false);
  const pendingSentRef = useRef<string | null>(null);

  const statusQuery = useQuery({
    queryKey: ["genie-status"],
    queryFn: api.genieStatus,
  });
  const convsQuery = useQuery({
    queryKey: ["conversations"],
    queryFn: api.listConversations,
  });
  const prefsQuery = useQuery({
    queryKey: ["preferences"],
    queryFn: api.getPreferences,
  });

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, liveDelta, liveTraces]);

  const speak = (text: string) => {
    if (!voiceOutput || typeof window === "undefined" || !("speechSynthesis" in window))
      return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(
      text.replace(/\*\*|\*|`/g, "").slice(0, 400)
    );
    utterance.lang = "en-IN";
    window.speechSynthesis.speak(utterance);
  };

  const sendMessage = async (rawText: string) => {
    const text = rawText.trim();
    if (!text || inFlightRef.current) return;
    inFlightRef.current = true;

    const userMsg: ChatMessage = {
      id: `local_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      role: "user",
      content: text,
      createdAt: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, userMsg]);
    setInput("");
    setStreaming(true);
    setLiveTraces([]);
    setLiveDelta("");

    try {
      await streamGenieChat({
        conversationId: useAppStore.getState().activeConversationId,
        message: text,
        onEvent: (event, data) => {
          if (event === "conversation" && typeof data.conversationId === "string") {
            setActiveConversationId(data.conversationId);
          } else if (event === "trace") {
            setLiveTraces((prev) => [...prev, data as unknown as ToolTraceEvent]);
          } else if (event === "delta" && typeof data.text === "string") {
            setLiveDelta((prev) => prev + data.text);
          } else if (event === "cart") {
            setCart(data as unknown as CartDTO);
            queryClient.invalidateQueries({ queryKey: ["cart"] });
          } else if (event === "preview") {
            setActivePreview(data as unknown as OrderPreviewDTO);
          } else if (event === "order") {
            queryClient.invalidateQueries({ queryKey: ["orders"] });
            queryClient.invalidateQueries({ queryKey: ["cart"] });
          } else if (event === "done") {
            const assistantMsg = data.message as unknown as ChatMessage;
            setMessages((prev) =>
              prev.some((m) => m.id === assistantMsg.id)
                ? prev
                : [...prev, assistantMsg]
            );
            setLiveDelta("");
            setLiveTraces([]);
            speak(assistantMsg.content);
            queryClient.invalidateQueries({ queryKey: ["conversations"] });
            queryClient.invalidateQueries({ queryKey: ["cart"] });
          } else if (event === "error") {
            setMessages((prev) => [
              ...prev,
              {
                id: `err_${Date.now()}`,
                role: "assistant",
                content: `Sorry, something went wrong: ${String(data.message ?? "Unknown error")}`,
                createdAt: new Date().toISOString(),
              },
            ]);
          }
        },
      });
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `err_${Date.now()}`,
          role: "assistant",
          content:
            err instanceof ApiClientError
              ? err.message
              : "Could not reach Genie right now. Please try again.",
          createdAt: new Date().toISOString(),
        },
      ]);
    } finally {
      inFlightRef.current = false;
      setStreaming(false);
    }
  };

  // Auto-run prompt passed from landing page hero (StrictMode-safe)
  useEffect(() => {
    const currentPending = useAppStore.getState().pendingPrompt;
    if (!currentPending || inFlightRef.current) return;
    if (pendingSentRef.current === currentPending) return;
    pendingSentRef.current = currentPending;
    setPendingPrompt(null);
    void sendMessage(currentPending);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingPrompt]);

  const handleLoadConversation = async (id: string) => {
    try {
      const { conversation } = await api.getConversation(id);
      setActiveConversationId(conversation.conversationId);
      setMessages(conversation.messages ?? []);
    } catch {
      // ignore
    }
  };

  const handleNewChat = () => {
    setActiveConversationId(null);
    setMessages([]);
    setLiveDelta("");
    setLiveTraces([]);
    pendingSentRef.current = null;
  };

  const handleToggleVoiceInput = () => {
    const SpeechRec =
      (window as any).SpeechRecognition ||
      (window as any).webkitSpeechRecognition;
    if (!SpeechRec) {
      setCartError("Voice input requires a browser supporting Web Speech API (Chrome/Edge).");
      return;
    }
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }
    const rec = new SpeechRec();
    rec.lang = "en-IN";
    rec.interimResults = false;
    rec.onresult = (e: any) => {
      const transcript = e.results?.[0]?.[0]?.transcript ?? "";
      if (transcript) setInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    recognitionRef.current = rec;
    setListening(true);
    rec.start();
  };

  const handleUpdateQty = async (itemId: string, nextQty: number) => {
    setCartError(null);
    try {
      const updated = await api.updateCartItem(itemId, nextQty);
      setCart(updated);
      setActivePreview(null); // Cart mutation invalidates previous preview
    } catch (err) {
      setCartError(err instanceof ApiClientError ? err.message : "Update failed");
    }
  };

  const handleClearCart = async () => {
    const updated = await api.clearCart();
    setCart(updated);
    setActivePreview(null);
  };

  const handlePreviewCheckout = async () => {
    setCartError(null);
    setPreviewBusy(true);
    try {
      const preview = await api.previewOrder({});
      setActivePreview(preview);
    } catch (err) {
      setCartError(err instanceof ApiClientError ? err.message : "Preview failed");
    } finally {
      setPreviewBusy(false);
    }
  };

  const handleOrderPlacedFromModal = (order: OrderDTO) => {
    setActivePreview(null);
    setCart(null);
    queryClient.invalidateQueries({ queryKey: ["cart"] });
    queryClient.invalidateQueries({ queryKey: ["orders"] });
    setMessages((prev) => [
      ...prev,
      {
        id: `ord_${Date.now()}`,
        role: "assistant",
        content: `Confirmed! Your order **${order.orderId}** from **${order.restaurantName}** for **${formatINR(order.total)}** is placed (ETA ~${order.eta.totalEtaMinutes} min).`,
        order,
        suggestions: ["Track my order"],
        createdAt: new Date().toISOString(),
      },
    ]);
  };

  return (
    <div className="flex h-[calc(100dvh-3.5rem-4.25rem)] overflow-hidden bg-canvas lg:h-[calc(100dvh-3.5rem)]">
      {/* Left sidebar: conversation history */}
      <aside className="hidden w-64 shrink-0 flex-col border-r border-border bg-surface lg:flex">
        <div className="p-4">
          <button
            type="button"
            onClick={handleNewChat}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-brand py-2.5 text-sm font-semibold text-white transition-colors hover:bg-brand-hover"
          >
            <Plus className="h-4 w-4" />
            New chat
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-3 pb-4">
          <p className="px-2 pb-2 text-[11px] font-semibold uppercase tracking-wider text-ink-subtle">
            Recent chats
          </p>
          <div className="space-y-1">
            {(convsQuery.data?.conversations ?? []).map((conv) => (
              <div
                key={conv.conversationId}
                className={cn(
                  "group flex items-center justify-between rounded-xl px-2.5 py-2 text-xs transition-colors",
                  activeConversationId === conv.conversationId
                    ? "bg-brand-soft font-semibold text-brand-ink"
                    : "text-ink-muted hover:bg-surface-soft hover:text-ink"
                )}
              >
                <button
                  type="button"
                  onClick={() => handleLoadConversation(conv.conversationId)}
                  className="min-w-0 flex-1 truncate text-left"
                >
                  {conv.title}
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await api.deleteConversation(conv.conversationId);
                    if (activeConversationId === conv.conversationId) handleNewChat();
                    queryClient.invalidateQueries({ queryKey: ["conversations"] });
                  }}
                  className="ml-1 hidden rounded p-0.5 text-ink-subtle hover:text-danger group-hover:block"
                  title="Delete chat"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            ))}
            {convsQuery.data?.conversations?.length === 0 && (
              <p className="px-2 text-xs text-ink-subtle">No past chats yet.</p>
            )}
          </div>
        </div>

        <div className="border-t border-border p-4 text-[11px] text-ink-subtle">
          <div className="flex items-center gap-1.5 font-medium text-brand-ink">
            <ShieldCheck className="h-3.5 w-3.5" />
            Guardrails active
          </div>
          <p className="mt-1">
            {formatDietLabel(user?.diet ?? "veg")}
            {user?.allergens?.length ? ` · no ${user.allergens.join(", ")}` : ""}
          </p>
          <p className="mt-1 font-mono text-[10px]">
            Engine: {statusQuery.data?.provider ?? "mcp"}
          </p>
        </div>
      </aside>

      {/* Center: Genie Conversational Chat */}
      <section className="flex min-w-0 flex-1 flex-col">
        {/* Mobile compact conversation selector & cart trigger */}
        <div className="flex items-center justify-between gap-2 border-b border-border bg-surface px-3 py-2 xl:hidden">
          <div className="flex min-w-0 items-center gap-1.5">
            <button
              type="button"
              onClick={handleNewChat}
              className="shrink-0 rounded-lg bg-brand-soft px-2.5 py-1 text-xs font-semibold text-brand-ink"
            >
              + New
            </button>
            {(convsQuery.data?.conversations?.length ?? 0) > 0 && (
              <select
                aria-label="Switch conversation"
                value={activeConversationId ?? ""}
                onChange={(e) => {
                  if (e.target.value) void handleLoadConversation(e.target.value);
                  else handleNewChat();
                }}
                className="max-w-[140px] truncate rounded-lg border border-border bg-canvas px-2 py-1 text-xs text-ink lg:hidden"
              >
                <option value="">Chats…</option>
                {convsQuery.data!.conversations.map((c) => (
                  <option key={c.conversationId} value={c.conversationId}>
                    {c.title}
                  </option>
                ))}
              </select>
            )}
          </div>
          <button
            type="button"
            onClick={() => useAppStore.getState().setCartDrawerOpen(true)}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-brand-soft px-3 py-1 text-xs font-semibold text-brand-ink"
          >
            <ShoppingBag className="h-3.5 w-3.5" />
            <span className="font-mono tabular-nums">
              {cart?.itemCount ?? 0} · {formatINR(cart?.total ?? 0)}
            </span>
          </button>
        </div>

        {/* Active diet & budget bar (easy link to edit profile) */}
        <div className="flex items-center justify-between gap-2 border-b border-border/70 bg-canvas px-4 py-1.5 text-[11px] text-ink-muted sm:px-8">
          <span className="inline-flex items-center gap-1.5 truncate">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-brand" />
            <span className="truncate">
              {formatDietLabel(user?.diet ?? "veg")}
              {user?.allergens?.length ? ` · no ${user.allergens.join(", ")}` : ""}
              {user?.defaultBudget ? ` · ₹${user.defaultBudget} budget` : ""}
            </span>
          </span>
          <button
            type="button"
            onClick={() => navigate("/profile")}
            className="shrink-0 font-semibold text-brand hover:underline"
          >
            Edit profile
          </button>
        </div>

        {/* Messages stream */}
        <div className="flex-1 overflow-y-auto px-4 py-6 sm:px-8">
          <div className="mx-auto max-w-2xl space-y-6">
            {messages.length === 0 && !streaming && (
              <div className="py-10 text-center">
                <span className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-soft text-brand">
                  <Sparkles className="h-6 w-6" />
                </span>
                <h1 className="mt-4 text-2xl font-bold tracking-tight text-ink">
                  What are you craving in {user?.city ?? "your city"}?
                </h1>
                <p className="mx-auto mt-2 max-w-md text-sm text-ink-muted">
                  Ask in English or Hinglish. Genie uses Twiggy&apos;s real MCP tools and never places an order without your explicit confirmation.
                </p>

                {prefsQuery.data?.usuals?.[0] && (
                  <button
                    type="button"
                    onClick={() =>
                      sendMessage(
                        `Show me ${prefsQuery.data!.usuals[0].dishName} from ${prefsQuery.data!.usuals[0].restaurantId}`
                      )
                    }
                    className="mt-4 inline-flex items-center gap-2 rounded-full border border-brand-border bg-brand-soft px-4 py-2 text-xs font-semibold text-brand-ink hover:bg-brand hover:text-white transition-colors"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    {prefsQuery.data.usuals[0].label}
                  </button>
                )}

                <div className="mt-6 grid gap-2 sm:grid-cols-2">
                  {QUICK_PROMPTS.map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => sendMessage(q)}
                      className="rounded-2xl border border-border bg-surface p-3.5 text-left text-xs font-medium text-ink transition-colors hover:border-brand-border hover:bg-brand-soft"
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {messages.map((msg) => (
              <motion.div
                key={msg.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.22 }}
                className={cn(
                  "flex",
                  msg.role === "user" ? "justify-end" : "justify-start"
                )}
              >
                <div
                  className={cn(
                    "max-w-[88%] rounded-2xl px-4 py-3",
                    msg.role === "user"
                      ? "bg-brand text-white"
                      : "w-full border border-border bg-surface text-ink shadow-soft"
                  )}
                >
                  {msg.role === "assistant" && msg.toolTraces && (
                    <ToolTracePanel traces={msg.toolTraces} />
                  )}
                  {msg.role === "user" ? (
                    <p className="text-[14px] leading-relaxed">{msg.content}</p>
                  ) : (
                    <MessageText content={msg.content} />
                  )}

                  {msg.preview && (
                    <button
                      type="button"
                      onClick={() => setActivePreview(msg.preview!)}
                      className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-brand px-3.5 py-2 text-xs font-semibold text-white hover:bg-brand-hover"
                    >
                      Review & confirm ({formatINR(msg.preview.total)})
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  )}

                  {msg.order && (
                    <button
                      type="button"
                      onClick={() => navigate(`/orders?order=${msg.order!.orderId}`)}
                      className="mt-3 inline-flex items-center gap-1.5 rounded-xl border border-brand-border bg-brand-soft px-3.5 py-2 text-xs font-semibold text-brand-ink hover:bg-brand hover:text-white transition-colors"
                    >
                      Track order {msg.order.orderId}
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  )}

                  {msg.role === "assistant" && msg.suggestions?.length ? (
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {msg.suggestions.map((s) => (
                        <button
                          key={s}
                          type="button"
                          disabled={streaming}
                          onClick={() => sendMessage(s)}
                          className="rounded-full border border-border bg-canvas px-3 py-1 text-[11px] font-medium text-ink-muted hover:border-brand-border hover:bg-brand-soft hover:text-brand-ink"
                        >
                          {s}
                        </button>
                      ))}
                    </div>
                  ) : null}
                </div>
              </motion.div>
            ))}

            {streaming && (
              <div className="w-full rounded-2xl border border-border bg-surface px-4 py-3 shadow-soft">
                <ToolTracePanel traces={liveTraces} />
                {liveDelta ? (
                  <MessageText content={liveDelta} />
                ) : (
                  <div className="flex items-center gap-2 text-sm text-ink-muted">
                    <Loader2 className="h-4 w-4 animate-spin text-brand" />
                    Thinking...
                  </div>
                )}
              </div>
            )}

            <div ref={endRef} />
          </div>
        </div>

        {/* Message input composer */}
        <div className="border-t border-border bg-surface px-4 py-3 sm:px-8">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendMessage(input);
            }}
            className="mx-auto flex max-w-2xl items-center gap-2 rounded-2xl border border-border bg-canvas p-1.5 focus-within:border-brand"
          >
            {typeof window !== "undefined" &&
              Boolean(
                (window as any).SpeechRecognition ||
                  (window as any).webkitSpeechRecognition
              ) && (
                <button
                  type="button"
                  onClick={handleToggleVoiceInput}
                  className={cn(
                    "rounded-xl p-2.5 transition-colors",
                    listening
                      ? "bg-danger-soft text-danger"
                      : "text-ink-muted hover:bg-surface-soft hover:text-ink"
                  )}
                  aria-label={listening ? "Stop voice input" : "Start voice input"}
                  title={listening ? "Stop listening" : "Voice input"}
                >
                  {listening ? (
                    <MicOff className="h-4 w-4" />
                  ) : (
                    <Mic className="h-4 w-4" />
                  )}
                </button>
              )}

            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              disabled={streaming}
              placeholder="Ask Genie in English or Hinglish..."
              className="flex-1 bg-transparent px-2 py-2 text-sm text-ink placeholder:text-ink-subtle focus:outline-none"
            />

            {typeof window !== "undefined" && "speechSynthesis" in window && (
              <button
                type="button"
                onClick={() => setVoiceOutput((v) => !v)}
                className={cn(
                  "rounded-xl p-2.5 transition-colors",
                  voiceOutput
                    ? "bg-brand-soft text-brand-ink"
                    : "text-ink-muted hover:bg-surface-soft hover:text-ink"
                )}
                aria-label={voiceOutput ? "Disable voice replies" : "Enable voice replies"}
                title={voiceOutput ? "Voice replies on" : "Voice replies off"}
              >
                {voiceOutput ? (
                  <Volume2 className="h-4 w-4" />
                ) : (
                  <VolumeX className="h-4 w-4" />
                )}
              </button>
            )}

            <button
              type="submit"
              disabled={streaming || !input.trim()}
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-brand text-white transition-colors hover:bg-brand-hover disabled:opacity-40"
              aria-label="Send message"
            >
              <Send className="h-4 w-4" />
            </button>
          </form>
        </div>
      </section>

      {/* Right panel: Live Shopping Cart */}
      <aside
        className={cn(
          "flex w-80 shrink-0 flex-col border-l border-border bg-surface",
          cartOpenMobile
            ? "fixed inset-y-14 right-0 z-40 shadow-lift xl:static xl:shadow-none"
            : "hidden xl:flex"
        )}
      >
        <div className="flex items-center justify-between border-b border-border px-5 py-4">
          <div className="flex items-center gap-2">
            <ShoppingBag className="h-4 w-4 text-brand" />
            <h2 className="font-bold text-ink">Live cart</h2>
          </div>
          {cart && cart.items.length > 0 && (
            <button
              type="button"
              onClick={handleClearCart}
              className="text-xs font-medium text-ink-subtle hover:text-danger"
            >
              Clear
            </button>
          )}
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4">
          {cartError && (
            <div className="mb-3 rounded-xl border border-danger-border bg-danger-soft px-3 py-2 text-xs text-danger">
              {cartError}
            </div>
          )}

          {!cart || cart.items.length === 0 ? (
            <div className="py-16 text-center">
              <ShoppingBag className="mx-auto h-8 w-8 text-ink-subtle/60" />
              <p className="mt-3 text-sm font-medium text-ink-muted">
                Your cart is empty
              </p>
              <p className="mt-1 text-xs text-ink-subtle">
                Ask Genie to add dishes—every item is checked against your safety profile.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {cart.restaurant && (
                <div className="rounded-xl bg-surface-soft px-3.5 py-2.5">
                  <p className="text-sm font-bold text-ink">
                    {cart.restaurant.name}
                  </p>
                  <p className="text-xs text-ink-muted">
                    {cart.restaurant.cuisine} · {cart.restaurant.city}
                  </p>
                </div>
              )}

              <div className="divide-y divide-border">
                {cart.items.map((item) => (
                  <div key={item.itemId} className="flex items-start justify-between gap-3 py-3">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-ink">
                        {item.name}
                      </p>
                      <p className="font-mono text-[11px] tabular-nums text-ink-subtle">
                        {item.dishId} · {formatINR(item.unitPrice)} each
                      </p>
                    </div>
                    <div className="flex flex-col items-end gap-1.5">
                      <div className="inline-flex items-center rounded-lg border border-border bg-canvas">
                        <button
                          type="button"
                          onClick={() => handleUpdateQty(item.itemId, item.quantity - 1)}
                          className="p-1 text-ink-muted hover:text-ink"
                          aria-label="Decrease quantity"
                        >
                          <Minus className="h-3 w-3" />
                        </button>
                        <span className="w-6 text-center font-mono text-xs font-semibold tabular-nums">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleUpdateQty(item.itemId, item.quantity + 1)}
                          className="p-1 text-ink-muted hover:text-ink"
                          aria-label="Increase quantity"
                        >
                          <Plus className="h-3 w-3" />
                        </button>
                      </div>
                      <span className="font-mono text-xs font-semibold tabular-nums text-ink">
                        {formatINR(item.lineTotal)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>

              {cart.eta && (
                <div className="flex items-center gap-1.5 text-xs text-ink-muted tabular-nums">
                  <Clock className="h-3.5 w-3.5 text-brand" />
                  ETA ~{cart.eta.totalEtaMinutes} min ({cart.eta.distanceKm} km)
                </div>
              )}

              {cart.validation.requiresHighValueConfirmation && (
                <p className="rounded-xl border border-spice/30 bg-spice-soft px-3 py-2 text-[11px] font-medium text-spice">
                  Above ₹2,000 — separate confirmation required at checkout.
                </p>
              )}
            </div>
          )}
        </div>

        {cart && cart.items.length > 0 && (
          <div className="border-t border-border bg-canvas p-5">
            <div className="space-y-1.5 text-xs tabular-nums">
              <div className="flex justify-between text-ink-muted">
                <span>Subtotal</span>
                <span className="font-mono">{formatINR(cart.subtotal)}</span>
              </div>
              <div className="flex justify-between text-ink-muted">
                <span>Delivery</span>
                <span className="font-mono">{formatINR(cart.deliveryFee)}</span>
              </div>
              <div className="flex justify-between border-t border-border pt-2 text-sm font-bold text-ink">
                <span>Total</span>
                <span className="font-mono">{formatINR(cart.total)}</span>
              </div>
            </div>

            <button
              type="button"
              disabled={previewBusy}
              onClick={handlePreviewCheckout}
              className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-brand py-2.5 text-sm font-semibold text-white transition-colors hover:bg-brand-hover disabled:opacity-60"
            >
              {previewBusy && <Loader2 className="h-4 w-4 animate-spin" />}
              Preview order
            </button>
          </div>
        )}
      </aside>
    </div>
  );
}
