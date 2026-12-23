import fs from "node:fs";
import path from "node:path";
import { createCommerceContainer } from "@twiggy/commerce";
import { connectDatabase, disconnectDatabase } from "@twiggy/database";
import { createLogger, loadConfig } from "@twiggy/shared";
import { createApiApp } from "./app.js";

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
  const logger = createLogger("api", config.logLevel);

  await connectDatabase(config.mongoUri);
  logger.info("Connected to MongoDB");

  const commerce = createCommerceContainer(config);
  if (config.orderSimulatorEnabled) {
    commerce.orderSimulator.start();
    logger.info("OrderLifecycleSimulator started", {
      intervalMs: config.orderSimulatorIntervalMs,
    });
  }

  const app = createApiApp({ config, commerce });
  const server = app.listen(config.apiPort, () => {
    logger.info("Twiggy Commerce API listening", {
      port: config.apiPort,
      evalTokenEnabled: config.evalTokenEnabled,
    });
  });

  const shutdown = async (signal: string) => {
    logger.info(`Received ${signal}, shutting down gracefully`);
    commerce.orderSimulator.stop();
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
  console.error("Fatal API startup error:", err);
  process.exit(1);
});
