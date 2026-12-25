import crypto from "node:crypto";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import {
  redactSensitive,
  TOOL_DISPLAY_LABELS,
  type ToolTraceEvent,
} from "@twiggy/shared";

export interface McpToolCallResult {
  ok: boolean;
  isError: boolean;
  data: Record<string, unknown>;
  rawText: string;
  durationMs: number;
}

export interface McpToolDefinition {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

/**
 * Wraps the official MCP SDK StreamableHTTPClientTransport so Genie Agent
 * interacts with the EXACT same remote /mcp endpoint and Bearer JWT auth as
 * external MCP clients (Claude Desktop, Cursor, MCP Inspector).
 */
export class GenieMcpClient {
  private readonly mcpUrl: string;
  private readonly bearerToken: string;
  private readonly onTrace?: (event: ToolTraceEvent) => void;
  private client: Client | null = null;
  private transport: StreamableHTTPClientTransport | null = null;
  public readonly traces: ToolTraceEvent[] = [];

  constructor(opts: {
    mcpUrl: string;
    bearerToken: string;
    onTrace?: (event: ToolTraceEvent) => void;
  }) {
    this.mcpUrl = opts.mcpUrl;
    this.bearerToken = opts.bearerToken;
    this.onTrace = opts.onTrace;
  }

  public async connect(): Promise<void> {
    if (this.client) return;
    this.transport = new StreamableHTTPClientTransport(new URL(this.mcpUrl), {
      requestInit: {
        headers: {
          Authorization: `Bearer ${this.bearerToken}`,
        },
      },
    });
    this.client = new Client({
      name: "twiggy-genie-agent",
      version: "1.0.0",
    });
    await this.client.connect(this.transport);
  }

  public async listTools(): Promise<McpToolDefinition[]> {
    await this.connect();
    const res = await this.client!.listTools();
    return res.tools.map((t) => ({
      name: t.name,
      description: t.description ?? "",
      inputSchema: (t.inputSchema as Record<string, unknown>) ?? {
        type: "object",
        properties: {},
      },
    }));
  }

  public async callTool(
    toolName: string,
    args: Record<string, unknown> = {}
  ): Promise<McpToolCallResult> {
    await this.connect();
    const traceId = `tr_${crypto.randomBytes(4).toString("hex")}`;
    const label = TOOL_DISPLAY_LABELS[toolName] ?? `Running ${toolName}`;
    const start = Date.now();

    const runningEvent: ToolTraceEvent = {
      id: traceId,
      toolName,
      label,
      status: "running",
      timestamp: new Date().toISOString(),
      argsPreview: redactSensitive(args) as Record<string, unknown>,
    };
    this.onTrace?.(runningEvent);

    try {
      const result = await this.client!.callTool({
        name: toolName,
        arguments: args,
      });

      const contentArr = (result.content ?? []) as Array<{
        type: string;
        text?: string;
      }>;
      const rawText = contentArr[0]?.text ?? "{}";
      let data: Record<string, unknown> = {};
      try {
        data = JSON.parse(rawText) as Record<string, unknown>;
      } catch {
        data = { text: rawText };
      }

      const isError = Boolean(result.isError) || data.ok === false;
      const durationMs = Date.now() - start;

      const finishedEvent: ToolTraceEvent = {
        id: traceId,
        toolName,
        label,
        status: isError ? "error" : "success",
        summary: buildReadableSummary(toolName, data, isError),
        durationMs,
        timestamp: new Date().toISOString(),
        argsPreview: redactSensitive(args) as Record<string, unknown>,
      };
      this.traces.push(finishedEvent);
      this.onTrace?.(finishedEvent);

      return { ok: !isError, isError, data, rawText, durationMs };
    } catch (err) {
      const durationMs = Date.now() - start;
      const msg = err instanceof Error ? err.message : String(err);
      const errEvent: ToolTraceEvent = {
        id: traceId,
        toolName,
        label,
        status: "error",
        summary: msg,
        durationMs,
        timestamp: new Date().toISOString(),
      };
      this.traces.push(errEvent);
      this.onTrace?.(errEvent);
      return {
        ok: false,
        isError: true,
        data: { ok: false, error: { code: "MCP_CALL_ERROR", message: msg } },
        rawText: msg,
        durationMs,
      };
    }
  }

  public async close(): Promise<void> {
    if (this.client) {
      await this.client.close().catch(() => {});
      this.client = null;
      this.transport = null;
    }
  }
}

function buildReadableSummary(
  toolName: string,
  data: Record<string, unknown>,
  isError: boolean
): string {
  if (isError) {
    const errObj = data.error as { message?: string; code?: string } | undefined;
    return errObj?.message ?? errObj?.code ?? "Blocked by safety guardrail";
  }

  switch (toolName) {
    case "search_restaurants": {
      const total = Number(data.totalRestaurants ?? 0);
      const excluded = Number(data.excludedByGuardrails ?? 0);
      return `Found ${total} eligible restaurant(s)${excluded > 0 ? ` (${excluded} unsafe dish(es) filtered)` : ""}`;
    }
    case "get_menu": {
      const rest = data.restaurant as { name?: string } | undefined;
      return `Loaded ${data.compatibleDishes ?? 0}/${data.totalDishes ?? 0} safe dishes from ${rest?.name ?? "restaurant"}`;
    }
    case "add_to_cart":
    case "update_cart_item":
    case "remove_cart_item": {
      const cart = data.cart as { itemCount?: number; total?: number } | undefined;
      return `Cart: ${cart?.itemCount ?? 0} item(s) · ₹${cart?.total ?? 0}`;
    }
    case "clear_cart":
      return "Cart cleared";
    case "view_cart": {
      const cart = data.cart as { itemCount?: number; total?: number } | undefined;
      return `${cart?.itemCount ?? 0} item(s) · ₹${cart?.total ?? 0}`;
    }
    case "preview_order": {
      const total = data.total ?? 0;
      const hv = data.requiresHighValueConfirmation ? " · Extra ₹2,000 confirmation required" : "";
      return `Preview ready: ₹${total}${hv}`;
    }
    case "place_order": {
      const order = data.order as { orderId?: string; status?: string } | undefined;
      return `Order ${order?.orderId ?? ""} placed (${order?.status ?? "PLACED"})`;
    }
    case "track_order": {
      const tr = data.tracking as { orderId?: string; status?: string } | undefined;
      return `${tr?.orderId ?? "Order"}: ${tr?.status ?? "unknown"}`;
    }
    case "cancel_order": {
      const ord = data.order as { orderId?: string } | undefined;
      return `Cancelled ${ord?.orderId ?? "order"}`;
    }
    default:
      return "Completed";
  }
}
