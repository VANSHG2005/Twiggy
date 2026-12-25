import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatINR(amount: number): string {
  return `₹${Math.round(amount).toLocaleString("en-IN")}`;
}

export function formatDietLabel(diet: string): string {
  switch (diet) {
    case "veg":
      return "Vegetarian";
    case "jain":
      return "Jain";
    case "eggetarian":
      return "Eggetarian";
    case "nonveg":
      return "Non-Veg";
    default:
      return diet;
  }
}

export function renderInlineMarkdown(text: string): Array<{
  type: "text" | "bold" | "italic";
  value: string;
}> {
  const parts: Array<{ type: "text" | "bold" | "italic"; value: string }> = [];
  const rx = /(\*\*[^*]+\*\*|\*[^*]+\*)/g;
  let last = 0;
  for (const m of text.matchAll(rx)) {
    const idx = m.index ?? 0;
    if (idx > last) parts.push({ type: "text", value: text.slice(last, idx) });
    const raw = m[0];
    if (raw.startsWith("**")) {
      parts.push({ type: "bold", value: raw.slice(2, -2) });
    } else {
      parts.push({ type: "italic", value: raw.slice(1, -1) });
    }
    last = idx + raw.length;
  }
  if (last < text.length) parts.push({ type: "text", value: text.slice(last) });
  return parts;
}
