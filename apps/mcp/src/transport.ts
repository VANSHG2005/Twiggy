import { randomUUID } from "node:crypto";
import type { Express, Request, Response } from "express";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { isInitializeRequest } from "@modelcontextprotocol/sdk/types.js";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CommerceContainer } from "@twiggy/commerce";
import { AppError, type AuthUser, type Logger } from "@twiggy/shared";
import { createTwiggyMcpServer } from "./tools.js";

export interface ManagedMcpSession {
  userId: string;
  transport: StreamableHTTPServerTransport;
  server: McpServer;
  createdAt: number;
  lastSeenAt: number;
}

/**
 * Abstraction over MCP session tracking.
 * Defaults to a bounded in-memory registry for single-instance deployments;
 * horizontal multi-replica deployments can supply a shared store / sticky routing.
 */
export interface McpSessionRegistry {
  get(sessionId: string): ManagedMcpSession | undefined;
  set(sessionId: string, session: ManagedMcpSession): void;
  delete(sessionId: string): boolean;
  size(): number;
  entries(): IterableIterator<[string, ManagedMcpSession]>;
  clear(): void;
}

export class InMemoryMcpSessionRegistry implements McpSessionRegistry {
  private readonly map = new Map<string, ManagedMcpSession>();
  private readonly maxSessions: number;

  constructor(maxSessions = 2000) {
    this.maxSessions = Math.max(10, maxSessions);
  }

  public get(sessionId: string): ManagedMcpSession | undefined {
    return this.map.get(sessionId);
  }

  public set(sessionId: string, session: ManagedMcpSession): void {
    if (this.map.size >= this.maxSessions && !this.map.has(sessionId)) {
      // Evict the oldest idle session to bound memory usage
      let oldestKey: string | undefined;
      let oldestSeen = Infinity;
      for (const [k, v] of this.map.entries()) {
        if (v.lastSeenAt < oldestSeen) {
          oldestSeen = v.lastSeenAt;
          oldestKey = k;
        }
      }
      if (oldestKey) {
        const evicted = this.map.get(oldestKey);
        this.map.delete(oldestKey);
        void evicted?.transport.close().catch(() => {});
        void evicted?.server.close().catch(() => {});
      }
    }
    this.map.set(sessionId, session);
  }

  public delete(sessionId: string): boolean {
    return this.map.delete(sessionId);
  }

  public size(): number {
    return this.map.size;
  }

  public entries(): IterableIterator<[string, ManagedMcpSession]> {
    return this.map.entries();
  }

  public clear(): void {
    this.map.clear();
  }
}

function sendJsonRpcError(
  res: Response,
  httpStatus: number,
  code: number,
  message: string
): void {
  res.status(httpStatus).json({
    jsonrpc: "2.0",
    error: { code, message },
    id: null,
  });
}

function extractBearer(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header) return null;
  const parts = header.trim().split(/\s+/);
  if (parts.length !== 2 || parts[0].toLowerCase() !== "bearer") return null;
  return parts[1] || null;
}

export interface MountMcpOptions {
  commerce: CommerceContainer;
  logger: Logger;
  path?: string;
  sessionRegistry?: McpSessionRegistry;
}

export interface McpEndpointHandle {
  activeSessionCount(): number;
  closeAll(): Promise<void>;
}

/**
 * Mounts official MCP Streamable HTTP endpoint (POST/GET/DELETE /mcp).
 * Every single request authenticates via Bearer JWT and binds MCP session
 * ownership strictly to req.user.id so cross-user session hijacking is impossible.
 */
export function mountMcpEndpoint(
  app: Express,
  opts: MountMcpOptions
): McpEndpointHandle {
  const { commerce, logger } = opts;
  const endpointPath = opts.path ?? "/mcp";
  const sessions: McpSessionRegistry =
    opts.sessionRegistry ?? new InMemoryMcpSessionRegistry();

  const authenticate = async (
    req: Request,
    res: Response
  ): Promise<AuthUser | null> => {
    const token = extractBearer(req);
    if (!token) {
      sendJsonRpcError(
        res,
        401,
        -32001,
        "Authentication required: supply Authorization: Bearer <JWT>"
      );
      return null;
    }
    try {
      return await commerce.authService.verifyToken(token);
    } catch (err) {
      const msg =
        err instanceof AppError ? err.message : "Invalid or expired bearer token";
      sendJsonRpcError(res, 401, -32001, msg);
      return null;
    }
  };

  app.post(endpointPath, async (req: Request, res: Response) => {
    const user = await authenticate(req, res);
    if (!user) return;

    const sessionId = req.headers["mcp-session-id"] as string | undefined;

    try {
      if (sessionId) {
        const existing = sessions.get(sessionId);
        if (!existing) {
          sendJsonRpcError(res, 404, -32004, "MCP session not found or expired");
          return;
        }
        if (existing.userId !== user.id) {
          logger.warn("Blocked cross-user MCP session access attempt", {
            sessionUserId: existing.userId,
            requestUserId: user.id,
          });
          sendJsonRpcError(
            res,
            403,
            -32003,
            "Forbidden: MCP session belongs to another user"
          );
          return;
        }
        existing.lastSeenAt = Date.now();
        await existing.transport.handleRequest(req, res, req.body);
        return;
      }

      if (!isInitializeRequest(req.body)) {
        sendJsonRpcError(
          res,
          400,
          -32000,
          "Bad Request: missing Mcp-Session-Id or not an initialize request"
        );
        return;
      }

      const mcpServer = createTwiggyMcpServer(commerce, user.id);
      let transportRef: StreamableHTTPServerTransport | undefined;

      const transport = new StreamableHTTPServerTransport({
        sessionIdGenerator: () => randomUUID(),
        onsessioninitialized: (sid: string) => {
          sessions.set(sid, {
            userId: user.id,
            transport: transportRef!,
            server: mcpServer,
            createdAt: Date.now(),
            lastSeenAt: Date.now(),
          });
          logger.debug("MCP session initialized", {
            sessionId: sid,
            userId: user.id,
          });
        },
      });
      transportRef = transport;

      transport.onclose = () => {
        if (transport.sessionId && sessions.get(transport.sessionId)) {
          sessions.delete(transport.sessionId);
          logger.debug("MCP session closed", {
            sessionId: transport.sessionId,
          });
        }
      };

      await mcpServer.connect(transport);
      await transport.handleRequest(req, res, req.body);
    } catch (err) {
      logger.error("MCP POST handler error", {
        message: err instanceof Error ? err.message : String(err),
      });
      if (!res.headersSent) {
        sendJsonRpcError(res, 500, -32603, "Internal MCP server error");
      }
    }
  });

  app.get(endpointPath, async (req: Request, res: Response) => {
    const user = await authenticate(req, res);
    if (!user) return;

    const sessionId = req.headers["mcp-session-id"] as string | undefined;
    if (!sessionId) {
      sendJsonRpcError(res, 400, -32000, "Missing Mcp-Session-Id header");
      return;
    }

    const session = sessions.get(sessionId);
    if (!session) {
      sendJsonRpcError(res, 404, -32004, "MCP session not found");
      return;
    }
    if (session.userId !== user.id) {
      sendJsonRpcError(
        res,
        403,
        -32003,
        "Forbidden: MCP session belongs to another user"
      );
      return;
    }

    session.lastSeenAt = Date.now();
    await session.transport.handleRequest(req, res);
  });

  app.delete(endpointPath, async (req: Request, res: Response) => {
    const user = await authenticate(req, res);
    if (!user) return;

    const sessionId = req.headers["mcp-session-id"] as string | undefined;
    if (!sessionId) {
      sendJsonRpcError(res, 400, -32000, "Missing Mcp-Session-Id header");
      return;
    }

    const session = sessions.get(sessionId);
    if (!session) {
      sendJsonRpcError(res, 404, -32004, "MCP session not found");
      return;
    }
    if (session.userId !== user.id) {
      sendJsonRpcError(
        res,
        403,
        -32003,
        "Forbidden: MCP session belongs to another user"
      );
      return;
    }

    try {
      await session.transport.handleRequest(req, res);
    } finally {
      sessions.delete(sessionId);
      await session.transport.close().catch(() => {});
      await session.server.close().catch(() => {});
    }
  });

  // Periodic sweep of idle sessions older than 2 hours
  const sweepTimer = setInterval(() => {
    const cutoff = Date.now() - 2 * 60 * 60 * 1000;
    for (const [sid, s] of sessions.entries()) {
      if (s.lastSeenAt < cutoff) {
        sessions.delete(sid);
        void s.transport.close().catch(() => {});
        void s.server.close().catch(() => {});
      }
    }
  }, 15 * 60 * 1000);
  sweepTimer.unref?.();

  return {
    activeSessionCount: () => sessions.size(),
    closeAll: async () => {
      clearInterval(sweepTimer);
      for (const [, s] of sessions.entries()) {
        await s.transport.close().catch(() => {});
        await s.server.close().catch(() => {});
      }
      sessions.clear();
    },
  };
}
