import express, { type Express, type Router } from "express";
import cors from "cors";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import type { CommerceContainer } from "@twiggy/commerce";
import { isDatabaseConnected } from "@twiggy/database";
import { createLogger, type AppConfig } from "@twiggy/shared";
import { createAuthMiddleware } from "./middleware/auth.js";
import { createErrorHandler } from "./middleware/errorHandler.js";
import { createAuthRouter } from "./routes/auth.js";
import { createCartRouter } from "./routes/cart.js";
import { createEvalRouter } from "./routes/eval.js";
import { createGroupsRouter } from "./routes/groups.js";
import { createOrdersRouter } from "./routes/orders.js";
import { createPreferencesRouter } from "./routes/preferences.js";
import { createRestaurantsRouter } from "./routes/restaurants.js";

export interface CreateApiAppOptions {
  config: AppConfig;
  commerce: CommerceContainer;
  genieRouter?: Router;
  mountMcp?: (app: Express) => void;
  disableRateLimit?: boolean;
}

export function createApiApp(opts: CreateApiAppOptions): Express {
  const { config, commerce } = opts;
  const logger = createLogger("api", config.logLevel);
  const app = express();

  app.disable("x-powered-by");
  // Required behind Render / Nginx reverse proxies so express-rate-limit uses real client IPs
  app.set("trust proxy", 1);
  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: "cross-origin" },
    })
  );

  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin) return callback(null, true);
        if (
          config.corsOrigins.includes("*") ||
          config.corsOrigins.includes(origin) ||
          !config.isProduction
        ) {
          return callback(null, true);
        }
        return callback(new Error("CORS origin denied"));
      },
      credentials: true,
      exposedHeaders: ["Mcp-Session-Id"],
    })
  );

  app.use(express.json({ limit: "1mb" }));

  // Basic request log (never logs Authorization headers or tokens)
  app.use((req, res, next) => {
    const start = Date.now();
    res.on("finish", () => {
      if (req.path === "/health") return;
      logger.debug("http_request", {
        method: req.method,
        path: req.path,
        status: res.statusCode,
        ms: Date.now() - start,
      });
    });
    next();
  });

  if (!opts.disableRateLimit) {
    const limiter = rateLimit({
      windowMs: config.rateLimitWindowMs,
      max: config.rateLimitMaxRequests,
      standardHeaders: true,
      legacyHeaders: false,
      message: {
        error: {
          code: "RATE_LIMITED",
          message: "Too many requests. Please slow down and try again.",
        },
      },
    });
    app.use("/api", limiter);
  }

  app.get("/", (_req, res) => {
    res.json({
      status: "ok",
      service: "twiggy-api",
      health: "/health",
      mcp: "/mcp",
    });
  });

  app.get("/health", (_req, res) => {
    const dbOk = isDatabaseConnected();
    res.status(dbOk ? 200 : 503).json({
      status: dbOk ? "ok" : "degraded",
      service: "twiggy-api",
      database: dbOk ? "connected" : "disconnected",
      timestamp: new Date().toISOString(),
    });
  });

  const requireAuth = createAuthMiddleware(commerce.authService);

  app.use("/api/auth", createAuthRouter(commerce.authService, requireAuth));
  app.use(
    "/api/eval",
    createEvalRouter(commerce.authService, config.evalTokenEnabled)
  );
  app.use(
    "/api/restaurants",
    createRestaurantsRouter(commerce.catalogService, requireAuth)
  );
  app.use("/api/cart", createCartRouter(commerce.cartService, requireAuth));
  app.use(
    "/api/orders",
    createOrdersRouter(
      commerce.orderService,
      commerce.orderSimulator,
      requireAuth
    )
  );
  app.use(
    "/api/preferences",
    createPreferencesRouter(commerce.preferenceService, requireAuth)
  );
  app.use(
    "/api/groups",
    createGroupsRouter(commerce.groupOrderService, requireAuth)
  );

  if (opts.genieRouter) {
    app.use("/api/genie", opts.genieRouter);
  }

  if (opts.mountMcp) {
    opts.mountMcp(app);
  }

  app.use((_req, res) => {
    res.status(404).json({
      error: { code: "NOT_FOUND", message: "Route not found" },
    });
  });

  app.use(createErrorHandler(logger));
  return app;
}
