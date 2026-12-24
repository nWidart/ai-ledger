// The blocks of the Project page. Each reads one payload another page reads, with the project as the filter, and draws, fails and
// retries on its own (Block). Figures come from the other pages' own components and model functions.
import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { motion } from "../../components/chart";
import { askedFor } from "../../components/refresh";
import type { ContextPayload, ErrorsPayload, InsightsPayload, LimitsPayload, LivePayload, Source, Totals, UsagePayload } from "../../api";
import { Judged, label as facetLabel, noFacets, outcomeLabel } from "../../components/facets";
import { DocsLink } from "../../components/DocsLink";
import { judged } from "../../url";
import { Ledger, LedgerRow } from "../../components/Ledger";
import { ChangeDetail, Facts, ModelLedger, TopSessions } from "../../components/sheets/ProjectSheet";
import { appLink, errorsHref, judgmentsHref, openSessionSheet, openToolSheet } from "../../components/sheets/session";
import { big, dur, num, pct, plural, usd } from "../../format";
import type { ApiState } from "../../useApi";
import { share } from "../context/context";
import { TokenPairs } from "../cost/TokenPairs";
import { FixPrompt } from "../errors/FixPrompt";
import { makeModel } from "../errors/model";
import { loadFixes } from "../errors/view";
import { sharePct } from "../limits/limits";
import { subjectAttrs } from "../../components/menu/subject";
import { Toggletip } from "../../components/Toggletip";
import { ContextGrid } from "./ContextGrid";
import { MeasureNow } from "./MeasureNow";
import { Table, type Column } from "../../components/table/Table";
import { contextGrid, errorsBlock, limitsBlock, type LimitCommitRow } from "./project";
import { SessionQuadrant } from "./quadrant/SessionQuadrant";

/** The page's view in words and links: the project and the shared keys, as a query string for another page. */
export interface Scope { project: string; range: number; source: Source | ""; auto: boolean; search: string }

const FRICTION_TOP = 3;

/** True once loading has gone on for 150 ms, as the app's other pages time their loading look. */
function useSlow(loading: boolean) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!loading) return;
    const t = setTimeout(() => setSlow(true), 150);
    return () => { clearTimeout(t); setSlow(false); };
  }, [loading]);
  return loading && slow;
}

/** How a block takes in new data, as useLanding does for a whole page, but for this block alone, so a payload that changed moves only
 *  the blocks that read it. When the block's data changes for a new view (view), after Refresh or after a failure, its bars grow in
 *  and, over earlier figures, it fades in; new data an ingest brought in the background swaps in quietly. An answer equal to the last
 *  keeps its reference (the query cache shares it), so a refresh that changed nothing moves nothing. */
function useLand(data: unknown, view: string, error: Error | undefined) {
  const client = useQueryClient(), ref = useRef<HTMLElement>(null);
  const shown = useRef({ data, view }), failed = useRef(false);
  useEffect(() => { if (error) failed.current = true; }, [error]);
  useLayoutEffect(() => {
    const was = shown.current;
    shown.current = { data, view };
    if (data === undefined || data === was.data) return;
    const quiet = was.data !== undefined && was.view === view && !askedFor(client) && !failed.current;
    failed.current = false;
    const el = ref.current;
    if (quiet || !motion() || !el) return;
    // Classes set here, not through className, so restarting the animation re-renders nothing.
    el.classList.remove("grow", "fade-in");
    void el.offsetWidth;
    el.classList.add("grow");
    if (was.data !== undefined) el.classList.add("fade-in");
    const t = setTimeout(() => el.classList.remove("grow"), 1100);
    return () => { clearTimeout(t); el.classList.remove("grow"); };
    // view is read with data, not watched: it changes before its answer comes, and the landing waits for that answer.
  }, [data]); // eslint-disable-line react-hooks/exhaustive-deps
  return ref;
}

/** One block: its heading with the link to its page, then its body once its data is in. A failed request says so with Retry
 *  and, when the block already has figures (a refresh failed), keeps them. The block is aria-busy while its request, or another it
 *  reads a line from (also), is under way; one of them taking a while dims its figures, and no other block's. The loading line is
 *  plain text, not a live region: aria-busy says it. href names the view, so the block lands anew when it changes. */
function Block<T>({ id, title, page, href, off, state, also = [], children }: { id: string; title: string; page: string; href: string; state: ApiState<T>;
  /** Why the page cannot show this view: said in the link's place. */
  off?: string; also?: readonly ApiState<unknown>[]; children: (d: T) => ReactNode }) {
  const { data, error, retry } = state;
  const loading = state.loading || also.some(s => s.loading), slow = useSlow(loading);
  const ref = useLand(data, href, error);
  return (
    <section ref={ref} className={"panel sect" + (slow && data ? " loading" : "")} id={id} aria-labelledby={id + "Title"} aria-busy={loading || undefined}>
      <header className="blk-head">
        <h2 id={id + "Title"}>{title}</h2>
        {off ? <span className="blk-off">{off}</span> : <a className="blk-open" href={href} onClick={appLink}>Open in {page}</a>}
      </header>
      {error && <div className="empty" role="alert">Could not load {title.toLowerCase()} ({error.message}). <button type="button" className="linkish" onClick={retry}>Retry</button>{" "}<DocsLink docs="reference/troubleshooting">Troubleshooting</DocsLink></div>}
      {data ? children(data) : !error && !off && <p className="empty">Loading…</p>}
    </section>
  );
}

/** A usage block's body when the project has no request in the view (the page says so above the blocks). */
const noRequests = <p className="empty">No requests in this view.</p>;

/** What the project did: eight figures the project sheet does not show (the sheet has cost, sessions, tokens and error counts), as
 *  Activity counts them, and a link to Live while sessions of it are running (a note with Retry when Live did not answer, so a failure
 *  does not read as no session, and a plain "Checking…" line while Live has not answered). A figure the store cannot give reads n/a. */
export const activityFacts = (t: Totals): [ReactNode, ReactNode][] => {
  const na = (v: number | null, f: (n: number) => string) => (v == null ? "n/a" : f(v));
  return [
    [num(t.prompts), "prompts"], [num(t.commits), "commits"], [num(t.active_days), "active days"],
    [num(t.requests), `requests, ${num(t.main_requests)} from the main thread`], [na(t.median_session_seconds, dur), "median session"],
    [na(t.cost_per_prompt, usd), "estimated cost per prompt"], [na(t.turns_per_prompt, n => num(n, 1)), "turns per prompt"],
    [na(t.interruption_rate, n => pct(n, 1)), "of prompts interrupted"],
  ];
};
export function ActivityBlock({ usage, live, scope }: { usage: ApiState<UsagePayload>; live: ApiState<LivePayload>; scope: Scope }) {
  const n = live.data?.sessions.length ?? 0;
  // The line stays in the page whatever it says, so Retry can put focus on it: the request clears its error, and the button goes.
  const line = useRef<HTMLParagraphElement>(null);
  const retry = () => { line.current?.focus(); live.retry(); };
  return (
    <Block id="activity" title="Activity" page="Activity" href={"/usage" + scope.search} state={usage} also={[live]}>
      {d => <>
        <div className="hint">{d.start ? `Last ${d.range} days` : "All time"}, from the range filter.</div>
        {d.totals.requests ? <Facts facts={activityFacts(d.totals)} /> : noRequests}
        <p className={"live-now" + (n > 0 ? "" : " muted")} ref={line} tabIndex={-1}>
          {live.error ? <>Could not load the sessions active now. <button type="button" className="linkish" onClick={retry}>Retry</button></>
            : !live.data && live.loading ? "Checking for active sessions…"
            : n > 0 && <a href={"/live" + scope.search} onClick={appLink}>{plural(n, "session")} active now</a>}
        </p>
      </>}
    </Block>
  );
}

/** The change against the previous period with the daily cost of both (the estimated cost alone for all time), the models by
 *  estimated cost, and each token kind's share of tokens beside its share of cost. */
export function CostBlock({ usage, scope }: { usage: ApiState<UsagePayload>; scope: Scope }) {
  return (
    <Block id="cost" title="Cost" page="Cost" href={"/cost" + scope.search} state={usage}>
      {d => <>
        <div className="hint">Estimated at API list prices.</div>
        {!d.totals.requests ? noRequests : <>
          {d.previous && d.start && d.changes?.some(c => c.project === scope.project) ? <ChangeDetail d={d} name={scope.project} />
            : <Facts facts={[[usd(d.totals.cost), d.start ? `est. cost, last ${d.range} days` : "est. cost, all time"]]} />}
          <h3>Models by estimated cost</h3>
          <ModelLedger key={scope.search} models={d.models} by="cost" />
          <h3>Tokens beside cost</h3>
          <TokenPairs t={d.totals} />
        </>}
      </>}
    </Block>
  );
}

/** The eight most expensive sessions; a row opens its session sheet over the page. */
export function SessionsBlock({ usage, scope }: { usage: ApiState<UsagePayload>; scope: Scope }) {
  return (
    <Block id="sessions" title="Sessions" page="Activity" href={"/usage" + scope.search} state={usage}>
      {d => !d.totals.requests ? noRequests : <>
        <div className="hint">The eight most expensive sessions of the project in this view. Select one for details.</div>
        <TopSessions top={d.top_sessions.slice(0, 8)} onSession={openSessionSheet} />
      </>}
    </Block>
  );
}

/** Every session of the view (the payload's newest 300) as a dot, cost across and tool calls up, split at the medians. The view key is
 *  what the user chose, as the block's own landing reads it, so newer figures of the same view keep the dot read. */
export function QuadrantBlock({ usage, scope }: { usage: ApiState<UsagePayload>; scope: Scope }) {
  return (
    <Block id="quadrant" title="Sessions by cost and tool calls" page="Activity" href={"/usage" + scope.search} state={usage}>
      {d => !d.totals.requests ? noRequests
        : <SessionQuadrant rows={d.sessions} totalSessions={d.totals.sessions} project={scope.project} view={scope.search} />}
    </Block>
  );
}

const COMMIT_COLUMNS: Column<LimitCommitRow>[] = [
  { id: "limit", header: "Limit", cell: c => c.name },
  { id: "points", header: "Points", align: "num", cell: c => num(c.points, 1) },
  { id: "commits", header: "Commits", align: "num", cell: c => num(c.commits) },
  { id: "perPoint", header: "Commits a point", align: "num", cell: c => num(c.commitsPerPoint, 2) },
];

type TypeRow = ReturnType<typeof errorsBlock>["types"][number];
const typeProps = (t: TypeRow) => subjectAttrs("category", t.cid);

/** The top error types: each one's errors, its rate and the change against the comparison period; the type links to the Errors page. */
function TopErrorTypes({ types, cmp, scope }: { types: TypeRow[]; cmp: string; scope: Scope }) {
  const columns = useMemo((): Column<TypeRow>[] => [
    { id: "type", header: "Type", cellProps: () => ({ className: "name" }),
      cell: t => <a href={errorsHref(scope.project, scope.range, undefined, { source: scope.source, cat: t.cid })} onClick={appLink}>{t.label}</a> },
    { id: "errors", header: "Errors", align: "num", cell: t => num(t.n) },
    { id: "rate", header: "Rate", align: "num", cell: t => t.rate == null ? "–" : `${num(t.rate, 2)}%` },
    { id: "change", header: <>Change {cmp}</>, align: "num", cellProps: t => ({ className: t.delta.cls }),
      cell: t => t.delta.title ? <Toggletip className="chg" label={t.delta.text} name={`Change: ${t.delta.text}`}>{t.delta.title}</Toggletip> : t.delta.text },
  ], [scope.project, scope.range, scope.source, cmp]);
  return <Table name="Top error types" rows={types} columns={columns} rowId={t => t.cid} rowProps={typeProps} />;
}

/** The project's failed calls, their rate and the top error types, as the Errors page counts them by default. */
export function ErrorsBlock({ errors, scope }: { errors: ApiState<ErrorsPayload>; scope: Scope }) {
  const model = useMemo(() => (errors.data ? makeModel(errors.data) : undefined), [errors.data]);
  // Errors owns the import. Until it succeeds, honor the browser's markers here too.
  const b = useMemo(() => (model ? errorsBlock(model, scope, loadFixes()) : undefined), [model, scope.project, scope.range, scope.source]);
  const state: ApiState<NonNullable<typeof b>> = { ...errors, data: b };
  return (
    <Block id="errors" title="Errors" page="Errors" href={errorsHref(scope.project, scope.range, undefined, { source: scope.source })} state={state}>
      {e => <>
        {!scope.auto && <div className="hint">Errors counts automated sessions too, whatever the filter says.</div>}
        {e.hidden > 0 && <div className="hint">{plural(e.hidden, "expected or muted error")} left out, as on Errors.</div>}
        {e.errors === 0 ? <p className="empty">No errors in this view.</p> : <>
          <Facts facts={[[num(e.errors), "failed tool calls"], [e.rate == null ? "n/a" : `${num(e.rate, 1)}%`, `error rate, ${num(e.calls)} calls`]]} />
          <TopErrorTypes types={e.types} cmp={e.cmp} scope={scope} />
          {errors.data && !errors.error &&
            <FixPrompt project={scope.project} source={scope.source} rules={e.rules} failures={e.failures} ambiguousProjects={errors.data.ambiguous_projects} checking={errors.loading} />}
        </>}
      </>}
    </Block>
  );
}

/** Starting context, its share of the window, growth per prompt, turns to the first compaction, and the sessions near the limit.
 *  Measure now shows for a project with Claude Code sessions in the view, or with a snapshot already. */
export function ContextBlock({ context, usage, scope }: { context: ApiState<ContextPayload>; usage: ApiState<UsagePayload>; scope: Scope }) {
  const na = (v: ReactNode) => v ?? "n/a";
  const claude = !!usage.data?.daily_sources.some(r => r.source === "claude");
  return (
    <Block id="context" title="Context" page="Context" href={"/context" + scope.search} state={context} also={[usage]}>
      {/* Keyed by the project: another project's list and Measure now start afresh, even when its Context comes from the cache. */}
      {c => <Fragment key={scope.project}>
        <ContextGrid model={contextGrid(c)} snapshot={c.overhead} onOpen={openToolSheet} />
        <Facts facts={[
        [c.starting.median == null ? "n/a" : big(c.starting.median), "median starting context, tokens"],
        [c.starting.window_share == null ? "n/a" : share(c.starting.window_share), "of the window at the start"],
        [c.growth.added_per_prompt == null ? "n/a" : big(c.growth.added_per_prompt), "tokens added per prompt"],
        [c.growth.to_compaction.turns == null ? "n/a" : num(c.growth.to_compaction.turns), "turns to the first compaction"],
        [na(usage.data && num(usage.data.totals.near_limit)), "sessions near the context limit"],
      ]} />
        {(claude || c.overhead) && <MeasureNow project={scope.project} />}
      </Fragment>}
    </Block>
  );
}

/** How many sessions /insights analysed, their outcomes and the top friction; a model's judgment, so tagged as on Activity's
 *  Judgments view, which it opens. With the source on another agent than Claude Code alone there is no such view, as Activity's
 *  switch says: the block says why in the link's place. */
export function InsightsBlock({ insights, scope }: { insights: ApiState<InsightsPayload>; scope: Scope }) {
  const href = judgmentsHref({ project: scope.project, range: scope.range, source: scope.source, automated: scope.auto });
  // On such a source the page asks for no judgments; figures kept from another source must not show under it.
  const off = scope.source && !judged(scope.source) ? noFacets(scope.source) : undefined;
  return (
    <Block id="insights" title="Session judgments" page="Judgments" href={href} off={off}
      state={off ? { ...insights, data: undefined, error: undefined, loading: false } : insights}>
      {d => {
        const c = d.coverage, n = c.facets, top = d.friction_families.slice(0, FRICTION_TOP), max = top[0]?.n ?? 0;
        if (!c.analysed) return <p className="empty">No session is analysed by <code>/insights</code> in this view.</p>;
        return <>
          <p className="blk-lede"><b>{num(c.analysed)} of {num(c.claude_sessions)}</b> Claude Code sessions analysed <Judged /></p>
          <h3>Outcomes</h3>
          <Ledger empty="No outcomes in this view.">{d.outcomes.map(o => <LedgerRow key={o.name} name={outcomeLabel(o.name)} title={o.name}
            share={n ? o.n / n : 0} value={pct(n ? o.n / n : 0)} side={num(o.n)} />)}</Ledger>
          <h3>Top friction</h3>
          <Ledger empty="No friction reported in this view.">{top.map(f => <LedgerRow key={f.family} name={facetLabel(f.family)} title={f.family}
            share={max ? f.n / max : 0} value={num(f.n)} side={plural(f.sessions, "session")} />)}</Ledger>
        </>;
      }}
    </Block>
  );
}

/** The project's share of each open window that names it, and its commits per point. Left out when there is nothing to show. */
export function LimitsBlock({ limits, scope }: { limits: ApiState<LimitsPayload>; scope: Scope }) {
  const b = useMemo(() => (limits.data ? limitsBlock(limits.data, scope.project) : undefined), [limits.data, scope.project]);
  // Nothing until the data is in: the block shows with rows, or with its error and Retry.
  if (!limits.error && !b) return null;
  const state: ApiState<NonNullable<typeof b>> = { ...limits, data: b ?? undefined };
  return (
    <Block id="limits" title="Plan limits" page="Limits" href={"/limits" + scope.search} state={state}>
      {l => <>
        {l.windows.length > 0 && <>
          <h3>Share of each open window</h3>
          <Ledger empty="">{l.windows.map(w => <LedgerRow key={w.key} name={w.name} share={w.share} value={sharePct(w.share)}
            side={w.points != null ? `≈ ${num(w.points, 1)} points` : ""} />)}</Ledger>
        </>}
        {l.commits.length > 0 && <>
          <h3>Commits per point</h3>
          <Table name="Commits per point" rows={l.commits} columns={COMMIT_COLUMNS} rowId={c => c.key} />
        </>}
      </>}
    </Block>
  );
}
