import React, { useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Loader2,
  Wrench,
} from "lucide-react";
import type { ToolTraceEvent } from "../lib/types";
import { cn } from "../lib/utils";

export default function ToolTracePanel({
  traces,
}: {
  traces: ToolTraceEvent[];
}) {
  const [expanded, setExpanded] = useState(false);
  if (!traces || traces.length === 0) return null;

  // Deduplicate running -> final trace by id so each tool shows its latest state
  const deduped = Array.from(
    traces.reduce((map, t) => map.set(t.id, t), new Map<string, ToolTraceEvent>()).values()
  );
  const runningCount = deduped.filter((t) => t.status === "running").length;
  const errorCount = deduped.filter((t) => t.status === "error").length;

  return (
    <div className="mb-2.5 rounded-xl border border-border bg-surface-soft/70 text-xs">
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left font-medium text-ink-muted hover:text-ink"
      >
        <span className="inline-flex items-center gap-1.5">
          {runningCount > 0 ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin text-brand" />
          ) : errorCount > 0 ? (
            <AlertCircle className="h-3.5 w-3.5 text-spice" />
          ) : (
            <Wrench className="h-3.5 w-3.5 text-brand" />
          )}
          <span>
            {runningCount > 0
              ? deduped[deduped.length - 1].label + "..."
              : `${deduped.length} MCP tool call${deduped.length > 1 ? "s" : ""}${errorCount > 0 ? ` · ${errorCount} blocked` : ""}`}
          </span>
        </span>
        {expanded ? (
          <ChevronUp className="h-3.5 w-3.5" />
        ) : (
          <ChevronDown className="h-3.5 w-3.5" />
        )}
      </button>

      {expanded && (
        <div className="divide-y divide-border border-t border-border px-3 py-1">
          {deduped.map((t) => (
            <div key={t.id} className="flex items-start justify-between gap-3 py-2">
              <div className="flex min-w-0 items-start gap-2">
                {t.status === "running" ? (
                  <Loader2 className="mt-0.5 h-3.5 w-3.5 shrink-0 animate-spin text-brand" />
                ) : t.status === "error" ? (
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-danger" />
                ) : (
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand" />
                )}
                <div className="min-w-0">
                  <p className="font-mono text-[11px] font-semibold text-ink">
                    {t.toolName}
                  </p>
                  <p
                    className={cn(
                      "text-[11px]",
                      t.status === "error" ? "text-danger" : "text-ink-muted"
                    )}
                  >
                    {t.summary ?? t.label}
                  </p>
                </div>
              </div>
              {t.durationMs !== undefined && (
                <span className="shrink-0 font-mono text-[10px] tabular-nums text-ink-subtle">
                  {t.durationMs}ms
                </span>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
