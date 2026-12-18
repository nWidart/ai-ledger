import type { ModelPoint } from "../../api";
import { dur, ms, num, pct } from "../../format";
import type { Metric } from "./search";

export const keyOf = (p: ModelPoint) => JSON.stringify([p.model, p.effort]);
export const label = (p: ModelPoint) => p.model + (p.effort ? " · " + p.effort : "");
export const sample = (p: ModelPoint) => `${num(p.n)} / ${num(p.eligible)}${p.n > 0 && p.n < 5 ? " · small sample" : ""}`;
export function shortName(p: ModelPoint) {
  return label(p).replace(/^claude-(opus|sonnet|haiku|fable)-(\d+)-(\d+)/i,
    (_, family: string, a: string, b: string) => family.charAt(0).toUpperCase() + family.slice(1) + " " + a + "." + b)
    .replace(/^gpt-/i, "GPT-").replace(/^grok-/i, "Grok ").replace(/-(sol|astra|build)\b/i, (_, s: string) => " " + s.charAt(0).toUpperCase() + s.slice(1));
}

export function color(p: ModelPoint) {
  const family = /^(?:claude-)?(opus|sonnet|haiku|fable|grok)|-(sol|astra)$/.exec(p.model);
  const tones: Record<string, string> = { opus: "2", sonnet: "4", haiku: "5", fable: "violet", grok: "teal", astra: "1", sol: "3" };
  const id = family?.[1] ?? family?.[2];

  let hash = 0;
  for (const c of keyOf(p)) hash = (31 * hash + c.charCodeAt(0)) | 0;
  if (id && !p.effort) return "var(--series-" + (id === "sol" && hash % 2 ? "5" : tones[id]) + ")";
  return `var(--series-${1 + Math.abs(hash) % 6})`;
}
export function format(metric: Metric, n?: number | null): string {
  if (n == null) return "–";
  if (n < 0) return "−" + format(metric, -n);
  switch (metric) {
    case "scatter": case "cost": case "commit": return n > 0 && n < 0.0001 ? "<$0.0001" : "$" + num(n, n > 0 && n < 0.01 ? 4 : 2);
    case "elapsed": case "retry":
      if (n >= 60 && n < 3600 && n % 60 !== 0) return num(n / 60, 1) + "m";
      return n > 0 && n < 1 ? ms(n * 1000) : dur(n);
    case "speed": return num(n, 1) + " tok/s";
    case "cache": return pct(n, 1);
    default: return num(n, Number.isInteger(n) ? 0 : 1);
  }
}
export const distribution = (m: Metric) => !["scatter", "commit", "cache", "speed"].includes(m);
