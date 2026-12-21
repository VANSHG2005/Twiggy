const SENSITIVE_KEY_PATTERN =
  /(authorization|token|password|passwordHash|secret|apiKey|api_key|jwt|cookie)/i;

export function redactSensitive(value: unknown): unknown {
  if (value === null || value === undefined) return value;
  if (typeof value === "string") {
    return value.replace(/Bearer\s+[A-Za-z0-9._-]+/gi, "Bearer [REDACTED]");
  }
  if (Array.isArray(value)) return value.map(redactSensitive);
  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = SENSITIVE_KEY_PATTERN.test(k) ? "[REDACTED]" : redactSensitive(v);
    }
    return out;
  }
  return value;
}

type LogLevel = "debug" | "info" | "warn" | "error";

const LEVEL_RANK: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
};

export interface Logger {
  debug(msg: string, meta?: Record<string, unknown>): void;
  info(msg: string, meta?: Record<string, unknown>): void;
  warn(msg: string, meta?: Record<string, unknown>): void;
  error(msg: string, meta?: Record<string, unknown>): void;
}

export function createLogger(service: string, level = "info"): Logger {
  const minRank = LEVEL_RANK[(level as LogLevel)] ?? LEVEL_RANK.info;

  const emit = (
    lvl: LogLevel,
    msg: string,
    meta?: Record<string, unknown>
  ): void => {
    if (LEVEL_RANK[lvl] < minRank) return;
    const entry = {
      ts: new Date().toISOString(),
      level: lvl,
      service,
      msg,
      ...(meta ? { meta: redactSensitive(meta) } : {}),
    };
    const line = JSON.stringify(entry);
    if (lvl === "error") console.error(line);
    else if (lvl === "warn") console.warn(line);
    else console.log(line);
  };

  return {
    debug: (msg, meta) => emit("debug", msg, meta),
    info: (msg, meta) => emit("info", msg, meta),
    warn: (msg, meta) => emit("warn", msg, meta),
    error: (msg, meta) => emit("error", msg, meta),
  };
}
