// One queryOptions() per endpoint: its key, URL and payload type in one place. Keys are [resource, ...parts] and the View
// is one part (Query hashes object keys whatever their order), built from its four fields only so an object with extra
// fields keys the same.
import { infiniteQueryOptions, queryOptions } from "@tanstack/react-query";
import {
  calendarUrl, contextUrl, modelsUrl, type ModelsPayload, type ModelEvidence, dayUrl, errorMarksUrl, errorUrl, errorsUrl, getJson, insightsUrl, limitsUrl, limitWindowUrl, liveSessionUrl, liveUrl, paletteUrl,
  promptUrl, sessionUrl, sessionsUrl, statusUrl, toolUrl, usageUrl,
  type BriefingPayload, type CalendarPayload, type ContextPayload, type Day, type DayView, type ErrorDetail, type ErrorsPayload, type InsightsPayload, type LimitHistoryRow,
  type LimitsPayload, type LimitWindowCurve, type LivePayload, type LiveSession, type PalettePayload, type SessionDetail, type SessionsPage,
  type Span, type Status, type ToolKind, type ToolPayload, type UsagePayload, type View,
} from "./api";
import type { Marks } from "./pages/errors/model";
import { mergeSession } from "./pages/live/live";

const view = (v: View): View => ({ project: v.project, range: v.range, automated: v.automated, source: v.source });
const get = <T,>(url: string, init?: RequestInit) => ({ signal }: { signal: AbortSignal }) => getJson<T>(url, { ...init, signal });

export const queries = {
  briefing: queryOptions({
    queryKey: ["briefing"], queryFn: get<BriefingPayload>("/api/briefing", { priority: "low" }),
    staleTime: 0, gcTime: 0, refetchOnWindowFocus: false,
  }),
  status: queryOptions({
    queryKey: ["status"],
    queryFn: get<Status>(statusUrl, { priority: "low" }), // a background poll never delays the page's own requests
    staleTime: 0,
    refetchInterval: q => (q.state.data?.ingesting ? 3_000 : 60_000),
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: "always",
  }),
  usage: (v: View, session = "") => queryOptions({ queryKey: ["usage", view(v), session], queryFn: get<UsagePayload>(usageUrl(v, session)) }),
  day: (v: View, day: Day, days: Span = 1) => queryOptions({ queryKey: ["day", view(v), day, days], queryFn: get<DayView>(dayUrl(v, day, days)) }),
  // The calendar takes no range, so a change of range does not refetch it.
  calendar: (v: View) => queryOptions({
    queryKey: ["calendar", { project: v.project, automated: v.automated, source: v.source }], queryFn: get<CalendarPayload>(calendarUrl(v)),
  }),
  sessions: (v: View, opts: Parameters<typeof sessionsUrl>[1] = {}) =>
    queryOptions({ queryKey: ["sessions", view(v), opts], queryFn: get<SessionsPage>(sessionsUrl(v, opts)) }),
  // The drawer's pages, loaded by offset. Its key differs from `sessions`' at index 1, so the two caches never collide.
  // No maxPages: a user who paged far wants those rows.
  // sort: the keys, first key first; none (or an empty list) is the list's own order.
  sessionPages: (v: View, { q, near, day, days, sort }: Omit<NonNullable<Parameters<typeof sessionsUrl>[1]>, "offset" | "limit"> = {}) =>
    infiniteQueryOptions({
      queryKey: ["sessions", "pages", view(v), { q, near, day, days, sort }],
      queryFn: ({ pageParam, signal }) => getJson<SessionsPage>(sessionsUrl(v, { q, near, day, days, sort, offset: pageParam }), { signal }),
      initialPageParam: 0,
      getNextPageParam: (last, pages) => {
        const loaded = pages.reduce((n, p) => n + p.sessions.length, 0);
        return loaded < last.total ? loaded : undefined;
      },
    }),
  session: (id: string) => queryOptions({ queryKey: ["session", id], queryFn: get<SessionDetail>(sessionUrl(id)) }),
  prompt: (id: string) => queryOptions({ queryKey: ["prompt", id], queryFn: get<{ text: string }>(promptUrl(id)) }),
  tool: (kind: ToolKind, name: string, v: View) =>
    queryOptions({ queryKey: ["tool", kind, name, view(v)], queryFn: get<ToolPayload>(toolUrl(kind, name, v)) }),
  palette: (v: View) => queryOptions({ queryKey: ["palette", view(v)], queryFn: get<PalettePayload>(paletteUrl(v)) }),
  // The limits page ignores `automated`, so a toggle of it does not refetch.
  limits: (v: View) =>
    queryOptions({ queryKey: ["limits", { project: v.project, range: v.range, source: v.source }], queryFn: get<LimitsPayload>(limitsUrl(v)) }),
  limitWindow: (h: Pick<LimitHistoryRow, "provider" | "limit_id" | "scope" | "start" | "resets_at">) =>
    queryOptions({
      queryKey: ["limits", "window", { provider: h.provider, limit_id: h.limit_id, scope: h.scope, start: h.start, resets_at: h.resets_at }],
      queryFn: get<LimitWindowCurve>(limitWindowUrl(h)),
    }),
  insights: (v: View) => queryOptions({ queryKey: ["insights", view(v)], queryFn: get<InsightsPayload>(insightsUrl(v)) }),
  models: (v: View, options: Record<string, string>) => queryOptions({
    queryKey: ["models", view(v), options], queryFn: get<ModelsPayload>(modelsUrl(v, options)),
  }),
  evidence: (v: View, options: Record<string, string>) => queryOptions({
    queryKey: ["models", "sessions", view(v), options], queryFn: get<ModelEvidence>(modelsUrl(v, options)),
  }),
  context: (v: View) => queryOptions({ queryKey: ["context", view(v)], queryFn: get<ContextPayload>(contextUrl(v)) }),
  errors: queryOptions({
    queryKey: ["errors"], refetchOnMount: "always",
    queryFn: async ({ client, queryKey, signal }): Promise<ErrorsPayload> => {
      // Other browsers' marker changes do not advance last_change. On a revisit only the marks need refreshing.
      const cached = client.getQueryState<ErrorsPayload>(queryKey);
      if (!cached?.data || cached.isInvalidated) return getJson<ErrorsPayload>(errorsUrl, { signal });
      const marks = await getJson<Marks>(errorMarksUrl, { signal });
      return { ...cached.data, fixes: marks.fixes, muted: marks.muted, undone: marks.undone };
    },
  }),
  errorMarks: queryOptions({ queryKey: ["errors", "marks"], queryFn: get<Marks>(errorMarksUrl) }),
  // A failed call's text does not change, so a sheet reopened later needs no refetch even after an ingest.
  errorDetail: (id: string) => queryOptions({ queryKey: ["errors", "detail", id], queryFn: get<ErrorDetail>(errorUrl(id)), staleTime: Infinity }),
  // Live. Always stale: no notice reaches a key the page does not show, so a key shown again (a session opened again, Live
  // opened again) draws what is cached and asks again. No focus refetch: the page's return to the tab is useLive's, which
  // knows about Pause. agents: with each session's agents, the Tree's. init: the fetch priority of useLive's recheck.
  liveList: (v: View, text = false, agents = false, init?: RequestInit) =>
    queryOptions({
      queryKey: ["live", "list", { project: v.project, automated: v.automated, source: v.source }, text, agents],
      queryFn: get<LivePayload>(liveUrl(v, text, agents), init),
      staleTime: 0,
      refetchOnWindowFocus: false,
    }),
  liveSession: (id: string, text = false, init?: RequestInit) =>
    queryOptions({
      queryKey: ["live", "session", id, text],
      // The catch-up: with this session cached, ask for what came after its cursor and merge it in; else ask from the start.
      queryFn: async ({ client, queryKey, signal }) => {
        const held = client.getQueryData<LiveSession>(queryKey), after = held?.cursor;
        return mergeSession(held, await getJson<LiveSession>(liveSessionUrl(id, { after, text }), { ...init, signal }), after != null);
      },
      staleTime: 0,
      refetchOnWindowFocus: false,
      // mergeSession keeps the object of every event it does not replace. Query's sharing compares by index, so once the
      // oldest events drop off the top every event would get a new object, and every row a redraw.
      structuralSharing: false,
    }),
};

/** What an ingest or Refresh invalidates: status is the watcher's own input, Live follows its own notices, and a failed
 *  call's full text never changes. */
export const isData = ({ queryKey: k }: { queryKey: readonly unknown[] }) =>
  k[0] !== "status" && k[0] !== "live" && !(k[0] === "errors" && k[1] === "detail");
