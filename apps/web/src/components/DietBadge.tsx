import React from "react";
import { Flame, Leaf, ShieldCheck } from "lucide-react";
import { cn } from "../lib/utils";

export function DietDot({
  vegType,
  jainFriendly,
  className,
}: {
  vegType: "veg" | "egg" | "nonveg";
  jainFriendly?: boolean;
  className?: string;
}) {
  const color =
    vegType === "veg"
      ? "border-brand text-brand"
      : vegType === "egg"
        ? "border-spice text-spice"
        : "border-danger text-danger";
  const dot =
    vegType === "veg"
      ? "bg-brand"
      : vegType === "egg"
        ? "bg-spice"
        : "bg-danger";

  return (
    <span className={cn("inline-flex items-center gap-1.5", className)}>
      <span
        className={cn(
          "inline-flex h-3.5 w-3.5 items-center justify-center rounded-[3px] border",
          color
        )}
        title={vegType}
      >
        <span className={cn("h-1.5 w-1.5 rounded-full", dot)} />
      </span>
      {jainFriendly && (
        <span className="inline-flex items-center gap-0.5 rounded-full bg-brand-soft px-1.5 py-0.5 text-[11px] font-medium text-brand-ink">
          <Leaf className="h-2.5 w-2.5" />
          Jain
        </span>
      )}
    </span>
  );
}

export function SpiceIndicator({ level }: { level: number }) {
  if (level <= 0) {
    return <span className="text-xs text-ink-subtle">Mild</span>;
  }
  const active = Math.min(5, Math.max(1, level));
  return (
    <span
      className="inline-flex items-center gap-0.5 text-spice"
      title={`Spice level ${level} out of 5`}
    >
      {Array.from({ length: Math.min(active, 3) }).map((_, i) => (
        <Flame key={i} className="h-3 w-3 fill-current" />
      ))}
      <span className="ml-0.5 font-mono text-[11px] tabular-nums text-ink-muted">
        {level}/5
      </span>
    </span>
  );
}

export function SafetyPill({ label }: { label: string }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-brand-border bg-brand-soft px-2.5 py-0.5 text-xs font-medium text-brand-ink">
      <ShieldCheck className="h-3.5 w-3.5" />
      {label}
    </span>
  );
}
