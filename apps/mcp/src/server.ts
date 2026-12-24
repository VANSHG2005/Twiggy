import fs from "node:fs";
import path from "node:path";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import { createCommerceContainer } from "@twiggy/commerce";
import {
  connectDatabase,
  disconnectDatabase,
  isDatabaseConnected,
} from "@twiggy/database";
import { createLogger, loadConfig } from "@twiggy/shared";
import { mountMcpEndpoint } from "./transport.js";

function loadDotEnv(): void {
  const candidates = [
    path.resolve(process.cwd(), ".env"),
    path.resolve(process.cwd(), "../../.env"),
  ];
  for (const envPath of candidates) {
    if (!fs.existsSync(envPath)) continue;
    const text = fs.readFileSync(envPath, "utf8");
    for (const rawLine of text.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith("#")) continue;
      const eq = line.indexOf("=");
      if (eq === -1) continue;
      const key = line.slice(0, eq).trim();
      const val = line.slice(eq + 1).trim();
      if (process.env[key] === undefined) {
        process.env[key] = val.replace(/^["']|["']$/g, "");
      }
    }
    break;
  }
}

async function main(): Promise<void> {
  loadDotEnv();
  const config = loadConfig();
  const logger = createLogger("mcp", config.logLevel);

  await connectDatabase(config.mongoUri);
  logger.info("Connected to MongoDB");

  const commerce = createCommerceContainer(config);
  const app = express();
  app.disable("x-powered-by");
  app.use(helmet({ crossOriginResourcePolicy: { policy: "cross-origin" } }));
  app.use(
    cors({
      origin: (origin, cb) => {
        if (
          !origin ||
          !config.isProduction ||
          config.corsOrigins.includes("*") ||
          config.corsOrigins.includes(origin)
        ) {
          return cb(null, true);
        }
        return cb(new Error("CORS origin denied"));
      },
      credentials: true,
      exposedHeaders: ["Mcp-Session-Id"],
    })
  );
  app.use(express.json({ limit: "1mb" }));

  const mcpHandle = mountMcpEndpoint(app, {
    commerce,
    logger,
    path: "/mcp",
  });

  app.get("/health", (_req, res) => {
    const dbOk = isDatabaseConnected();
    res.status(dbOk ? 200 : 503).json({
      status: dbOk ? "ok" : "degraded",
      service: "twiggy-mcp",
      database: dbOk ? "connected" : "disconnected",
      activeSessions: mcpHandle.activeSessionCount(),
      timestamp: new Date().toISOString(),
    });
  });

  const server = app.listen(config.mcpPort, () => {
    logger.info("Twiggy MCP Streamable HTTP server listening", {
      port: config.mcpPort,
      endpoint: "/mcp",
    });
  });

  const shutdown = async (signal: string) => {
    logger.info(`Received ${signal}, shutting down MCP server`);
    await mcpHandle.closeAll();
    server.close(async () => {
      await disconnectDatabase();
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10000).unref();
  };

  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
}

main().catch((err) => {
  console.error("Fatal MCP server startup error:", err);
  process.exit(1);
});
