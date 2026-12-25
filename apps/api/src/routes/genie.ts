import crypto from "node:crypto";
import { Router, type RequestHandler } from "express";
import type { PreferenceService } from "@twiggy/commerce";
import {
  GenieConversationModel,
  type IGenieConversation,
} from "@twiggy/database";
import type { GenieAgent } from "@twiggy/genie-agent";
import { genieChatRequestSchema } from "@twiggy/schemas";
import {
  AppError,
  type GenieConversationMessage,
  type ToolTraceEvent,
} from "@twiggy/shared";

async function loadOrCreateConversation(
  userId: string,
  conversationId: string | undefined,
  firstMessage: string
): Promise<IGenieConversation> {
  if (conversationId) {
    const existing = await GenieConversationModel.findOne({ conversationId });
    if (!existing) {
      throw AppError.notFound(
        "Conversation not found",
        "CONVERSATION_NOT_FOUND"
      );
    }
    if (existing.userId !== userId) {
      throw AppError.forbidden(
        "You do not have permission to access this conversation.",
        "CONVERSATION_OWNERSHIP_MISMATCH"
      );
    }
    return existing;
  }

  const newId = `conv_${crypto.randomBytes(6).toString("hex")}`;
  const title =
    firstMessage.length > 48
      ? `${firstMessage.slice(0, 45).trim()}...`
      : firstMessage;

  return GenieConversationModel.create({
    conversationId: newId,
    userId,
    title: title || "New Genie Chat",
    messages: [],
    state: { lastListedDishes: [] },
  });
}

export function createGenieRouter(opts: {
  agent: GenieAgent;
  preferenceService: PreferenceService;
  requireAuth: RequestHandler;
}): Router {
  const { agent, preferenceService, requireAuth } = opts;
  const router = Router();
  router.use(requireAuth);

  router.get("/status", (_req, res) => {
    res.json({
      provider: agent.getActiveProvider(),
      mcpBacked: true,
      streaming: true,
    });
  });

  router.get("/conversations", async (req, res, next) => {
    try {
      const list = await GenieConversationModel.find({ userId: req.user!.id })
        .sort({ updatedAt: -1 })
        .limit(30)
        .select("conversationId title updatedAt createdAt")
        .lean();
      res.json({ conversations: list });
    } catch (err) {
      next(err);
    }
  });

  router.post("/conversations", async (req, res, next) => {
    try {
      const conv = await GenieConversationModel.create({
        conversationId: `conv_${crypto.randomBytes(6).toString("hex")}`,
        userId: req.user!.id,
        title: "New Genie Chat",
        messages: [],
        state: { lastListedDishes: [] },
      });
      res.status(201).json({ conversation: conv });
    } catch (err) {
      next(err);
    }
  });

  router.get("/conversations/:conversationId", async (req, res, next) => {
    try {
      const conv = await GenieConversationModel.findOne({
        conversationId: req.params.conversationId,
      }).lean();
      if (!conv) {
        throw AppError.notFound("Conversation not found", "CONVERSATION_NOT_FOUND");
      }
      if (conv.userId !== req.user!.id) {
        throw AppError.forbidden("Forbidden", "CONVERSATION_OWNERSHIP_MISMATCH");
      }
      res.json({ conversation: conv });
    } catch (err) {
      next(err);
    }
  });

  router.delete("/conversations/:conversationId", async (req, res, next) => {
    try {
      const conv = await GenieConversationModel.findOne({
        conversationId: req.params.conversationId,
      });
      if (!conv) {
        throw AppError.notFound("Conversation not found", "CONVERSATION_NOT_FOUND");
      }
      if (conv.userId !== req.user!.id) {
        throw AppError.forbidden("Forbidden", "CONVERSATION_OWNERSHIP_MISMATCH");
      }
      await conv.deleteOne();
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  router.post("/chat", async (req, res, next) => {
    try {
      const parsed = genieChatRequestSchema.parse(req.body);
      const user = req.user!;
      const conv = await loadOrCreateConversation(
        user.id,
        parsed.conversationId,
        parsed.message
      );

      const prefs = await preferenceService
        .getPersonalizedSuggestions(user, 2)
        .catch(() => null);

      const history = conv.messages.map((m) => ({
        role: m.role,
        content: m.content,
      }));

      const result = await agent.runTurn({
        user,
        bearerToken: req.bearerToken!,
        userMessage: parsed.message,
        conversationHistory: history,
        state: conv.state ?? { lastListedDishes: [] },
        usualsHint: prefs?.contextualHint,
      });

      const userMsg: GenieConversationMessage = {
        id: `msg_${crypto.randomBytes(5).toString("hex")}`,
        role: "user",
        content: parsed.message,
        createdAt: new Date().toISOString(),
      };
      const assistantMsg: GenieConversationMessage = {
        id: `msg_${crypto.randomBytes(5).toString("hex")}`,
        role: "assistant",
        content: result.reply,
        toolTraces: result.toolTraces,
        preview: result.preview,
        order: result.order,
        suggestions: result.suggestions,
        createdAt: new Date().toISOString(),
      };

      if (conv.messages.length === 0) {
        conv.title =
          parsed.message.length > 48
            ? `${parsed.message.slice(0, 45).trim()}...`
            : parsed.message;
      }
      conv.messages.push(userMsg, assistantMsg);
      conv.state = result.state;
      conv.markModified("messages");
      conv.markModified("state");
      await conv.save();

      res.json({
        conversationId: conv.conversationId,
        title: conv.title,
        message: assistantMsg,
        provider: result.provider,
        model: result.model,
        toolTraces: result.toolTraces,
        preview: result.preview,
        order: result.order,
        cart: result.cart,
        suggestions: result.suggestions,
        latencyMs: result.latencyMs,
        usage: result.usage,
        flags: result.flags,
      });
    } catch (err) {
      next(err);
    }
  });

  // Bonus G1: SSE streaming chat with live MCP tool-call trace events
  router.post("/chat/stream", async (req, res, next) => {
    let parsed: { conversationId?: string; message: string };
    try {
      parsed = genieChatRequestSchema.parse(req.body);
    } catch (err) {
      next(err);
      return;
    }

    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no");
    res.flushHeaders?.();

    const send = (event: string, data: unknown) => {
      if (!res.writableEnded) {
        res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
      }
    };

    try {
      const user = req.user!;
      const conv = await loadOrCreateConversation(
        user.id,
        parsed.conversationId,
        parsed.message
      );

      send("conversation", {
        conversationId: conv.conversationId,
        title: conv.title,
      });

      const prefs = await preferenceService
        .getPersonalizedSuggestions(user, 2)
        .catch(() => null);

      const history = conv.messages.map((m) => ({
        role: m.role,
        content: m.content,
      }));

      const liveTraces: ToolTraceEvent[] = [];
      const result = await agent.runTurn({
        user,
        bearerToken: req.bearerToken!,
        userMessage: parsed.message,
        conversationHistory: history,
        state: conv.state ?? { lastListedDishes: [] },
        usualsHint: prefs?.contextualHint,
        onTrace: (event) => {
          liveTraces.push(event);
          send("trace", event);
        },
      });

      // Stream response in readable word chunks for smooth UX
      const chunks = result.reply.match(/.{1,18}(\s|$)|\S+/g) ?? [result.reply];
      for (const chunk of chunks) {
        send("delta", { text: chunk });
        await new Promise((r) => setTimeout(r, 12));
      }

      if (result.cart) send("cart", result.cart);
      if (result.preview) send("preview", result.preview);
      if (result.order) send("order", result.order);

      const userMsg: GenieConversationMessage = {
        id: `msg_${crypto.randomBytes(5).toString("hex")}`,
        role: "user",
        content: parsed.message,
        createdAt: new Date().toISOString(),
      };
      const assistantMsg: GenieConversationMessage = {
        id: `msg_${crypto.randomBytes(5).toString("hex")}`,
        role: "assistant",
        content: result.reply,
        toolTraces: result.toolTraces,
        preview: result.preview,
        order: result.order,
        suggestions: result.suggestions,
        createdAt: new Date().toISOString(),
      };

      if (conv.messages.length === 0) {
        conv.title =
          parsed.message.length > 48
            ? `${parsed.message.slice(0, 45).trim()}...`
            : parsed.message;
      }
      conv.messages.push(userMsg, assistantMsg);
      conv.state = result.state;
      conv.markModified("messages");
      conv.markModified("state");
      await conv.save();

      send("done", {
        conversationId: conv.conversationId,
        title: conv.title,
        message: assistantMsg,
        provider: result.provider,
        model: result.model,
        latencyMs: result.latencyMs,
        suggestions: result.suggestions,
      });
    } catch (err) {
      const message =
        err instanceof AppError
          ? err.message
          : err instanceof Error
            ? err.message
            : "Streaming error";
      send("error", { message });
    } finally {
      if (!res.writableEnded) res.end();
    }
  });

  return router;
}
