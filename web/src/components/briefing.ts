import { useSyncExternalStore } from "react";
import type { BriefingPayload, Status } from "../api";
import { num, plural } from "../format";
import { alertText } from "../pages/limits/limits";
import { formatSearch } from "../url";

// One key so an opt-out also forgets the baseline. An enabled record without a visit has no successful snapshot yet.
const KEY = "ai-ledger-return-briefing";
const listeners = new Set<() => void>();
const changed = () => listeners.forEach(f => f());
const storage = (e: StorageEvent) => { if (e.key === KEY || e.key === null) changed(); };
const subscribe = (f: () => void) => {
  if (!listeners.size) addEventListener("storage", storage);
  listeners.add(f);
  return () => { listeners.delete(f); if (!listeners.size) removeEventListener("storage", storage); };
};

interface Visit { at: string; waiting: number | null; alert: string; cost: number | null }
type Setting = "off" | "blocked" | "on";
function read(): { setting: Setting; visit?: Visit } {
  let raw;
  try { raw = localStorage.getItem(KEY); } catch { return { setting: "blocked" }; }
  if (!raw) return { setting: "off" };
  try {
    const saved = JSON.parse(raw);
    if (saved?.on !== true) return { setting: "off" };
    const v = saved.visit;
    if (v && typeof v.at === "string" && Number.isFinite(Date.parse(v.at)) && new Date(v.at).toISOString() === v.at
      && typeof v.alert === "string" && (v.waiting === null || (Number.isSafeInteger(v.waiting) && v.waiting >= 0))
      && (v.cost === null || (Number.isFinite(v.cost) && v.cost >= 0))) return { setting: "on", visit: v };
    return { setting: "on" };
  } catch { return { setting: "off" }; }
}

export const useBriefingSetting = () => useSyncExternalStore(subscribe, () => read().setting);
export function setBriefing(on: boolean, visit?: Visit) {
  try {
    if (on) localStorage.setItem(KEY, JSON.stringify({ on, visit }));
    else localStorage.removeItem(KEY);
    changed();
    return true;
  } catch { return false; }
}

interface Item { page: string; href: string; text: string }
export interface Briefing { since: string; at: string; items: Item[] }

/** Commit only a successful visible visit. Read again at completion in case another tab opted out or got there first. */
export function compareVisit(data: BriefingPayload, status: Status): Briefing | null {
  const { setting, visit: last } = read();
  if (setting !== "on" || document.hidden) return null;
  const { at, cost_24h: cost } = data, waiting = status.live_waiting ?? null, a = status.limits_alert;
  // A slower tab must not roll the cutoff back. A stored date ahead of the clock still needs a fresh baseline.
  if (last && last.at >= at && Date.parse(last.at) <= Date.now()) return null;
  // Alert identity ignores small movements in the forecast, percent and measurement freshness.
  const alert = a ? JSON.stringify([a.kind, a.provider, a.label, a.resets_at]) : "";
  if (!setBriefing(true, { at, waiting, alert, cost }) || !last || last.at >= at) return null;
  const items: Item[] = [];
  if (waiting != null && last.waiting != null && waiting > last.waiting)
    items.push({ page: "Live", href: "/live", text: `${plural(waiting, "session")} waiting for you` });
  const repeated = data.repeated.filter(r => r.second_last > last.at), first = repeated[0];
  if (first) items.push({ page: "Errors", href: "/errors" + formatSearch({ range: "0", cat: first.id }),
    text: `${first.label} repeated${repeated.length > 1 ? ` (+${plural(repeated.length - 1, "more type")})` : ""}` });
  if (a && alert !== last.alert && a.resets_at > at)
    items.push({ page: "Limits", href: "/limits", text: alertText(a) });
  if (cost != null && last.cost != null && Math.abs(cost - last.cost) >= Math.max(5, last.cost * 0.25))
    items.push({ page: "Cost", href: "/cost?range=7", text: `24h usage estimate ${cost > last.cost ? "up" : "down"} from $${num(last.cost, 2)} to $${num(cost, 2)}` });
  return items.length ? { since: last.at, at, items } : null;
}
