import {
  DEFAULT_BASE_DELIVERY_FEE_INR,
  DEFAULT_CONFIRMATION_TTL_MINUTES,
  DEFAULT_DELIVERY_SPEED_KMH,
  DEFAULT_HIGH_VALUE_THRESHOLD_INR,
} from "./constants.js";

export type LlmProviderOption =
  | "auto"
  | "gemini"
  | "openrouter"
  | "openai"
  | "deterministic";

export interface AppConfig {
  nodeEnv: string;
  isProduction: boolean;
  mongoUri: string;
  jwtSecret: string;
  jwtExpiresIn: string;
  bcryptRounds: number;
  apiPort: number;
  mcpPort: number;
  apiPublicUrl: string;
  mcpPublicUrl: string;
  corsOrigins: string[];
  deliverySpeedKmh: number;
  baseDeliveryFeeInr: number;
  highValueThresholdInr: number;
  confirmationTtlMinutes: number;
  orderSimulatorEnabled: boolean;
  orderSimulatorIntervalMs: number;
  evalTokenEnabled: boolean;
  rateLimitWindowMs: number;
  rateLimitMaxRequests: number;
  llmProvider: LlmProviderOption;
  geminiApiKey?: string;
  geminiModel: string;
  openRouterApiKey?: string;
  openRouterModel: string;
  openAiApiKey?: string;
  openAiModel: string;
  weatherApiUrl?: string;
  logLevel: string;
}

function parseBool(val: string | undefined, fallback: boolean): boolean {
  if (val === undefined || val === "") return fallback;
  return val.toLowerCase() === "true" || val === "1";
}

function parseIntSafe(val: string | undefined, fallback: number): number {
  if (!val) return fallback;
  const parsed = Number.parseInt(val, 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function parseFloatSafe(val: string | undefined, fallback: number): number {
  if (!val) return fallback;
  const parsed = Number.parseFloat(val);
  return Number.isFinite(parsed) ? parsed : fallback;
}

const DEV_FALLBACK_SECRET = "twiggy-genie-dev-only-jwt-secret-change-in-prod-32c";

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const nodeEnv = env.NODE_ENV ?? "development";
  const isProduction = nodeEnv === "production";
  const jwtSecret = env.JWT_SECRET?.trim() || "";

  if (isProduction && jwtSecret.length < 16) {
    throw new Error(
      "JWT_SECRET must be set to at least 16 characters in production."
    );
  }

  const rawProvider = (env.LLM_PROVIDER ?? "auto").toLowerCase();
  const llmProvider: LlmProviderOption =
    rawProvider === "gemini" ||
    rawProvider === "openrouter" ||
    rawProvider === "openai" ||
    rawProvider === "deterministic"
      ? rawProvider
      : "auto";

  const corsOrigins = (
    env.CORS_ORIGINS ??
    "http://localhost:5173,http://localhost:4173,http://127.0.0.1:5173"
  )
    .split(",")
    .map((o) => o.trim())
    .filter(Boolean);

  return {
    nodeEnv,
    isProduction,
    mongoUri: env.MONGODB_URI ?? "mongodb://127.0.0.1:27017/twiggy_genie",
    jwtSecret: jwtSecret || DEV_FALLBACK_SECRET,
    jwtExpiresIn: env.JWT_EXPIRES_IN ?? "7d",
    bcryptRounds: parseIntSafe(env.BCRYPT_ROUNDS, 10),
    apiPort: parseIntSafe(env.API_PORT ?? env.PORT, 4000),
    mcpPort: parseIntSafe(env.MCP_PORT, 4001),
    apiPublicUrl: env.API_PUBLIC_URL ?? "http://localhost:4000",
    mcpPublicUrl: env.MCP_PUBLIC_URL ?? "http://localhost:4001/mcp",
    corsOrigins,
    deliverySpeedKmh: Math.max(
      5,
      parseFloatSafe(env.DELIVERY_SPEED_KMH, DEFAULT_DELIVERY_SPEED_KMH)
    ),
    baseDeliveryFeeInr: Math.max(
      0,
      parseFloatSafe(env.BASE_DELIVERY_FEE_INR, DEFAULT_BASE_DELIVERY_FEE_INR)
    ),
    highValueThresholdInr: Math.max(
      1,
      parseFloatSafe(
        env.HIGH_VALUE_ORDER_THRESHOLD_INR,
        DEFAULT_HIGH_VALUE_THRESHOLD_INR
      )
    ),
    confirmationTtlMinutes: Math.max(
      1,
      parseIntSafe(
        env.CONFIRMATION_TTL_MINUTES,
        DEFAULT_CONFIRMATION_TTL_MINUTES
      )
    ),
    orderSimulatorEnabled: parseBool(env.ORDER_SIMULATOR_ENABLED, true),
    orderSimulatorIntervalMs: Math.max(
      500,
      parseIntSafe(env.ORDER_SIMULATOR_INTERVAL_MS, 15000)
    ),
    evalTokenEnabled: parseBool(env.EVAL_TOKEN_ENABLED, !isProduction),
    rateLimitWindowMs: Math.max(
      1000,
      parseIntSafe(env.RATE_LIMIT_WINDOW_MS, 60000)
    ),
    rateLimitMaxRequests: Math.max(
      10,
      parseIntSafe(env.RATE_LIMIT_MAX_REQUESTS, 300)
    ),
    llmProvider,
    geminiApiKey: env.GEMINI_API_KEY?.trim() || undefined,
    geminiModel: env.GEMINI_MODEL ?? "gemini-2.5-flash",
    openRouterApiKey: env.OPENROUTER_API_KEY?.trim() || undefined,
    openRouterModel: env.OPENROUTER_MODEL ?? "google/gemini-2.5-flash",
    openAiApiKey: env.OPENAI_API_KEY?.trim() || undefined,
    openAiModel: env.OPENAI_MODEL ?? "gpt-4o-mini",
    weatherApiUrl: env.WEATHER_API_URL?.trim() || undefined,
    logLevel: env.LOG_LEVEL ?? "info",
  };
}
