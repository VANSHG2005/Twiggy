import type { AppConfig } from "@twiggy/shared";
import type { McpToolDefinition } from "./mcpClient.js";

export type ResolvedLlmProvider =
  | "gemini"
  | "openrouter"
  | "openai"
  | "deterministic";

export interface LlmToolCall {
  id: string;
  name: string;
  args: Record<string, unknown>;
}

export interface LlmUsage {
  promptTokens: number | null;
  completionTokens: number | null;
  estimatedCostUsd: number | null;
}

export interface LlmTurnResult {
  text: string;
  toolCalls: LlmToolCall[];
  usage: LlmUsage;
  model: string;
}

export interface LlmChatMessage {
  role: "system" | "user" | "assistant" | "tool";
  content: string;
  toolCallId?: string;
  toolName?: string;
  toolCalls?: LlmToolCall[];
}

export function resolveProvider(config: AppConfig): ResolvedLlmProvider {
  if (config.llmProvider === "deterministic") return "deterministic";
  if (config.llmProvider === "gemini" && config.geminiApiKey) return "gemini";
  if (config.llmProvider === "openrouter" && config.openRouterApiKey)
    return "openrouter";
  if (config.llmProvider === "openai" && config.openAiApiKey) return "openai";

  // Auto mode picks first configured key, otherwise deterministic MCP-backed planner
  if (config.geminiApiKey) return "gemini";
  if (config.openRouterApiKey) return "openrouter";
  if (config.openAiApiKey) return "openai";
  return "deterministic";
}

function estimateCostUsd(
  model: string,
  promptTokens: number,
  completionTokens: number
): number | null {
  const m = model.toLowerCase();
  if (m.includes("gemini-2.5-flash") || m.includes("gemini-2.0-flash")) {
    return (promptTokens * 0.15 + completionTokens * 0.6) / 1_000_000;
  }
  if (m.includes("gpt-4o-mini")) {
    return (promptTokens * 0.15 + completionTokens * 0.6) / 1_000_000;
  }
  return null;
}

export async function callLlmWithTools(params: {
  provider: Exclude<ResolvedLlmProvider, "deterministic">;
  config: AppConfig;
  messages: LlmChatMessage[];
  tools: McpToolDefinition[];
}): Promise<LlmTurnResult> {
  const { provider, config, messages, tools } = params;

  if (provider === "gemini") {
    return callGemini({
      apiKey: config.geminiApiKey!,
      model: config.geminiModel,
      messages,
      tools,
    });
  }

  const endpoint =
    provider === "openrouter"
      ? "https://openrouter.ai/api/v1/chat/completions"
      : "https://api.openai.com/v1/chat/completions";
  const apiKey =
    provider === "openrouter" ? config.openRouterApiKey! : config.openAiApiKey!;
  const model =
    provider === "openrouter" ? config.openRouterModel : config.openAiModel;

  return callOpenAiCompatible({ endpoint, apiKey, model, messages, tools });
}

async function callOpenAiCompatible(params: {
  endpoint: string;
  apiKey: string;
  model: string;
  messages: LlmChatMessage[];
  tools: McpToolDefinition[];
}): Promise<LlmTurnResult> {
  const formattedMessages = params.messages.map((m) => {
    if (m.role === "tool") {
      return {
        role: "tool",
        tool_call_id: m.toolCallId,
        content: m.content,
      };
    }
    if (m.role === "assistant" && m.toolCalls?.length) {
      return {
        role: "assistant",
        content: m.content || null,
        tool_calls: m.toolCalls.map((tc) => ({
          id: tc.id,
          type: "function",
          function: {
            name: tc.name,
            arguments: JSON.stringify(tc.args),
          },
        })),
      };
    }
    return { role: m.role, content: m.content };
  });

  const body = {
    model: params.model,
    temperature: 0.2,
    messages: formattedMessages,
    tools: params.tools.map((t) => ({
      type: "function",
      function: {
        name: t.name,
        description: t.description,
        parameters: t.inputSchema,
      },
    })),
    tool_choice: "auto",
  };

  const res = await fetch(params.endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${params.apiKey}`,
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`LLM request failed (${res.status}): ${errText.slice(0, 300)}`);
  }

  const json = (await res.json()) as {
    choices?: Array<{
      message?: {
        content?: string | null;
        tool_calls?: Array<{
          id: string;
          function: { name: string; arguments: string };
        }>;
      };
    }>;
    usage?: { prompt_tokens?: number; completion_tokens?: number };
  };

  const msg = json.choices?.[0]?.message;
  const toolCalls: LlmToolCall[] = (msg?.tool_calls ?? []).map((tc) => {
    let args: Record<string, unknown> = {};
    try {
      args = JSON.parse(tc.function.arguments || "{}") as Record<string, unknown>;
    } catch {
      args = {};
    }
    return { id: tc.id, name: tc.function.name, args };
  });

  const promptTokens = json.usage?.prompt_tokens ?? null;
  const completionTokens = json.usage?.completion_tokens ?? null;
  const cost =
    promptTokens !== null && completionTokens !== null
      ? estimateCostUsd(params.model, promptTokens, completionTokens)
      : null;

  return {
    text: msg?.content ?? "",
    toolCalls,
    usage: {
      promptTokens,
      completionTokens,
      estimatedCostUsd: cost,
    },
    model: params.model,
  };
}

function stripUnsupportedGeminiSchemaKeys(
  schema: unknown
): Record<string, unknown> {
  if (!schema || typeof schema !== "object") return { type: "OBJECT" };
  const obj = schema as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (k === "$schema" || k === "additionalProperties" || k === "default") {
      continue;
    }
    if (k === "properties" && v && typeof v === "object") {
      const props: Record<string, unknown> = {};
      for (const [pk, pv] of Object.entries(v as Record<string, unknown>)) {
        props[pk] = stripUnsupportedGeminiSchemaKeys(pv);
      }
      out.properties = props;
    } else if (k === "items" && v && typeof v === "object") {
      out.items = stripUnsupportedGeminiSchemaKeys(v);
    } else {
      out[k] = v;
    }
  }
  return out;
}

async function callGemini(params: {
  apiKey: string;
  model: string;
  messages: LlmChatMessage[];
  tools: McpToolDefinition[];
}): Promise<LlmTurnResult> {
  const systemText = params.messages
    .filter((m) => m.role === "system")
    .map((m) => m.content)
    .join("\n\n");

  const contents: Array<Record<string, unknown>> = [];
  for (const m of params.messages) {
    if (m.role === "system") continue;
    if (m.role === "user") {
      contents.push({ role: "user", parts: [{ text: m.content }] });
    } else if (m.role === "assistant") {
      const parts: Array<Record<string, unknown>> = [];
      if (m.content) parts.push({ text: m.content });
      for (const tc of m.toolCalls ?? []) {
        parts.push({ functionCall: { name: tc.name, args: tc.args } });
      }
      contents.push({ role: "model", parts });
    } else if (m.role === "tool") {
      let parsed: Record<string, unknown> = {};
      try {
        parsed = JSON.parse(m.content) as Record<string, unknown>;
      } catch {
        parsed = { output: m.content };
      }
      contents.push({
        role: "function",
        parts: [
          {
            functionResponse: {
              name: m.toolName ?? "tool",
              response: parsed,
            },
          },
        ],
      });
    }
  }

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    params.model
  )}:generateContent?key=${encodeURIComponent(params.apiKey)}`;

  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: systemText }] },
      contents,
      tools: [
        {
          functionDeclarations: params.tools.map((t) => ({
            name: t.name,
            description: t.description,
            parameters: stripUnsupportedGeminiSchemaKeys(t.inputSchema),
          })),
        },
      ],
      generationConfig: { temperature: 0.2 },
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Gemini request failed (${res.status}): ${errText.slice(0, 300)}`);
  }

  const json = (await res.json()) as {
    candidates?: Array<{
      content?: {
        parts?: Array<{
          text?: string;
          functionCall?: { name: string; args?: Record<string, unknown> };
        }>;
      };
    }>;
    usageMetadata?: {
      promptTokenCount?: number;
      candidatesTokenCount?: number;
    };
  };

  const parts = json.candidates?.[0]?.content?.parts ?? [];
  const textParts = parts.filter((p) => p.text).map((p) => p.text!);
  const toolCalls: LlmToolCall[] = parts
    .filter((p) => p.functionCall)
    .map((p, i) => ({
      id: `gem_tc_${Date.now()}_${i}`,
      name: p.functionCall!.name,
      args: p.functionCall!.args ?? {},
    }));

  const promptTokens = json.usageMetadata?.promptTokenCount ?? null;
  const completionTokens = json.usageMetadata?.candidatesTokenCount ?? null;
  const cost =
    promptTokens !== null && completionTokens !== null
      ? estimateCostUsd(params.model, promptTokens, completionTokens)
      : null;

  return {
    text: textParts.join("\n").trim(),
    toolCalls,
    usage: { promptTokens, completionTokens, estimatedCostUsd: cost },
    model: params.model,
  };
}
