import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent } from "react";
import { limitsUrl, viewOf, type LimitHistoryRow, type LimitsPayload, type LimitWindow, type View, type WindowUsedRow } from "../../api";
import { ChartTable } from "../../components/DataTable";
import { Drawer } from "../../components/Drawer";
import { RangeFilter, SOURCE_LABELS } from "../../components/Filters";
import { HowMeasured } from "../../components/HowMeasured";
import { modified } from "../../components/keys";
import { subjectAttrs } from "../../components/menu/subject";
import { DocsLink } from "../../components/DocsLink";
import { PageSkeleton } from "../../components/PageSkeleton";
import { Table, type Column } from "../../components/table/Table";
import { Toggletip } from "../../components/Toggletip";
import { useLanding } from "../../components/useLanding";
import { big, num, plural, usd } from "../../format";
import { navigate, useView } from "../../url";
import { queries } from "../../queries";
import { useApi } from "../../useApi";
import { LimitChart } from "./LimitChart";
import { barKey, barName, bindingWindow, caption, capText, chartRows, closedWindow, hasScenario, headroom, historyStrips, MIN_BAR, pace, paceRates, planName, pointText, recentText, resetPct, sharePct, shareText, span, status, stripNote, stripSummary, surfacesText, usedHint, usedHref, usedRange, usedRangeName, whenDay, windowName, windowNotes, type Strip } from "./limits";
import "./limits.css";

/** The view Limits answers: limits are per account, so it has no project. */
const limitsView = (v: View): View => ({ ...v, project: "" });
/** That view in words for banners and status lines: "Codex, last 30 days". */
const limitsName = (v: View) => [v.source && SOURCE_LABELS[v.source], v.range ? `last ${v.range} days` : "all time"].filter(Boolean).join(", ");

/** A provider may have polled since this particular window was read. Use the window's
 *  snapshot for both forecasts and keep provider diagnostics separate. */
function Reading({ w, now }: { w: LimitWindow; now: string }) {
  const age = w.last_snapshot && span(Date.parse(now) - Date.parse(w.last_snapshot));
  return <span className="reading">
    {w.current == null ? "No reading yet" : <>
      {w.measured ? "measured" : <span className="chip est">estimated</span>}
      {" · "}<span>{age ? `last read ${age} ago` : "no reading yet"}</span>
    </>}
  </span>;
}

/** The heading answers "will I run out?" in at most two figures: a window already at its limit and until when, the window that
 *  stops the user first with its percent now and when it runs out, or the fullest one with its percent at reset (or now). */
function Lede({ d }: { d: LimitsPayload }) {
  const w = bindingWindow(d);
  if (!w) return <h1 className="lede" id="lede" tabIndex={-1}>No plan limits seen yet.</h1>;
  const f = w.forecast;
  return <><h1 className="lede" id="lede" tabIndex={-1} aria-live="polite" aria-describedby="lead-reading">{w.at_limit
    ? <><b>{windowName(w)}</b> is at its limit until <span className="when">{whenDay(w.resets_at)}</span>.</>
    : d.binding!.runs_out && f?.hits_at
    ? <><b>{windowName(w)}</b>, at {num(w.current)}% now, runs out <span className="when">{whenDay(f.hits_at)}</span>.</>
    : <>No limit runs out at the current pace. <span className="then">Fullest: <b>{windowName(w)}</b>{f?.at_reset != null
      ? <>, about {resetPct(f.at_reset)}% at reset.</> : <>, at {num(w.current)}% now.</>}</span></>}</h1>
    <p className="lead-reading" id="lead-reading">Account-wide · <Reading w={w} now={d.now} /></p></>;
}

/** Per provider: when the limits were last read and how long ago, measured or estimated, and what is wrong with the readings. */
function Freshness({ d }: { d: LimitsPayload }) {
  return <ul className="fresh" aria-label="Limit data">{d.freshness.map(f => {
    const bad = f.flags.filter(x => x !== "no snapshots"), last = f.polled ? f.last_ok ?? f.last_snapshot : f.last_snapshot;
    return <li key={f.provider}><b>{f.provider_label}</b>{" "}
      {last ? <>{f.measured ? "measured" : "estimated"} · last {f.polled ? "poll" : "reading"} {whenDay(last)} ({span(Date.parse(d.now) - Date.parse(last))} ago)</>
        : "no limit readings yet"}
      {bad.map(x => <span key={x} className="chip warn">{x}</span>)}
      {f.error && bad.length > 0 && <span className="muted"> ({f.error})</span>}</li>;
  })}</ul>;
}

/** What the window's use was spent on, in the card's Details: its top projects and models, linking to Cost. */
function Used({ w, now }: { w: LimitWindow; now: string }) {
  const u = w.used;
  if (!u) return null;
  const range = usedRangeName(usedRange(w, now));
  const near = `${range}, the nearest preset to this window's start (Cost has no custom ranges)`;
  const open = (e: MouseEvent<HTMLAnchorElement>) => {
    if (!(e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey)) { e.preventDefault(); navigate(e.currentTarget.getAttribute("href")!); }
  };
  // A project's row is the project for the context menu, as a project row is on every page.
  const list = (title: string, rows: { key: string; r: WindowUsedRow; link?: string; project?: string }[]) => rows.length > 0 && <div>
    <h5>{title}</h5>
    <ul>{rows.map(({ key, r, link, project }) => <li key={key} {...subjectAttrs("project", project)}>
      {link ? <a href={link} onClick={open} aria-label={`${key} in Cost, ${range}`} title={`Open ${key} in Cost: ${near}`}>{key}</a> : <span>{key}</span>}
      <span className="used-share">{sharePct(r.share)}</span><span className="muted">{usd(r.cost)}</span>
      {r.points != null && <span className="muted">≈ {num(r.points, 1)} points</span>}</li>)}</ul>
  </div>;
  return (
    <div className="lim-used">
      <h4>What used this window</h4>
      <div className="used-lists">
        {list("Projects", u.projects.map(r => ({ key: r.project, r, link: usedHref(w, now, r.project), project: r.project })))}
        {list("Models", u.models.map(r => ({ key: r.model, r })))}
      </div>
      <p className="muted used-note">Counted local agent use only, at API list prices ({usd(u.total)} here); use elsewhere is not in it.</p>
      <a className="used-open" href={usedHref(w, now)} title={`Open in Cost: ${near}`} onClick={open}>Open in Cost · {range}</a>
    </div>
  );
}

type ChartRow = ReturnType<typeof chartRows>[number];
type ModelRow = LimitsPayload["value"]["limits"][number]["models"][number];
const MODEL_COLUMNS: Column<ModelRow>[] = [
  { id: "model", header: "Model", cell: m => <>{m.model}{!m.priced && <span className="chip">unpriced</span>}</> },
  { id: "points", header: "Points used", align: "num", cell: m => num(m.points, 1) },
  { id: "tokens", header: "Tokens a point", align: "num", cell: m => big(m.tokens_per_point) },
];

/** The chart as a table: sampled times from start to reset and now, each with its percent and the safe pace after now. A closed
 *  window (now null) has no now and no safe pace, so its table has no such column. */
function ChartData({ w, now }: { w: LimitWindow; now: string | null }) {
  const rows = chartRows(w, now);
  const columns = useMemo((): Column<ChartRow>[] => [
    { id: "time", header: "Time", cell: r => <>{whenDay(r.p.t)}{r.now && " (now)"}</> },
    { id: "used", header: "Used", cell: r => pointText(r.p) },
    ...(now != null ? [{ id: "safe", header: "Safe pace", align: "num" as const, cell: (r: ChartRow) => r.safe == null ? "–" : `${num(r.safe, 1)}%` }] : []),
  ], [now]);
  if (!rows.length) return null;
  return <Table name={`${windowName(w)}, chart data`} rows={rows} columns={columns} rowId={r => r.p.t} />;
}

/** The card's Details: every figure that is not in its header or footer, behind one button. */
function Details({ w, now, id }: { w: LimitWindow; now: string; id: string }) {
  const f = w.forecast, p = pace(w, now), cap = capText(w), recent = recentText(w), share = shareText(w), surfaces = surfacesText(w);
  return (
    <div className="lim-details" id={id}>
      <p className={"cap-text" + (w.at_limit || f?.hits_at ? " out" : "")}>{caption(w)}{!w.at_limit && f?.kind === "flat" && <> <span className="chip">flat rate</span></>}</p>
      {recent && <p className={"cap-note" + (f?.recent_hits_at ? " warn" : "")}>{recent}</p>}
      {p.rate && <p className="cap-note">{p.rate[0]!.toUpperCase() + p.rate.slice(1)}{p.verdict && <> · <b>{p.verdict}</b></>}</p>}
      {share && <p className="cap-note">{share}</p>}
      {surfaces && <p className="cap-note">{surfaces}</p>}
      {cap && <p className="cap-note">{cap}</p>}
      <Used w={w} now={now} />
      <ChartData w={w} now={now} />
    </div>
  );
}

function WindowCard({ w, d, recent }: { w: LimitWindow; d: LimitsPayload; recent: boolean }) {
  const st = status(w), rates = paceRates(w), top = w.used && usedHint(w.used);
  const [open, setOpen] = useState(false), id = useId();
  return (
    <section className="panel lim-card" aria-label={windowName(w)}>
      <header>
        <h3>{windowName(w)}{w.plan && <span className="muted"> · {planName(w.plan)}</span>}</h3>
        <div className="now-pct"><b>{w.current == null ? "–" : `${num(w.current)}%`}</b>
          {" "}<span className={"lim-status" + (st.out ? " out" : "")}>{st.out && <span aria-hidden="true">▲ </span>}{st.text}</span>
          <Reading w={w} now={d.now} /></div>
      </header>
      <LimitChart w={w} now={d.now} events={d.events} recent={recent} />
      <dl className="lim-foot">
        <div><dt>Headroom</dt><dd>{headroom(w, d.now)}</dd></div>
        <div><dt>Pace</dt>{rates
          ? <dd className={rates.hot ? "hot" : undefined}>{rates.hot && <span aria-hidden="true">▲ </span>}{rates.now} vs {rates.safe} safe{rates.hot && <span className="sr">, running hot</span>}</dd>
          : <dd className="muted">–{w.no_forecast && <Toggletip name="Why no pace">{w.no_forecast}</Toggletip>}</dd>}</div>
        <div><dt>Top</dt><dd><span>{top ?? "–"}</span>
          <button type="button" className="linkish lim-more" aria-label={`Details of ${windowName(w)}`} aria-expanded={open}
            aria-controls={open ? id : undefined} onClick={() => setOpen(!open)}>Details</button></dd></div>
      </dl>
      {open && <Details w={w} now={d.now} id={id} />}
    </section>
  );
}

/** One limit's closed windows as a row of bars, oldest left, with its unused and hits summary. The bars are buttons in one tab
 *  stop (a roving tabindex): Left and Right move between them, Home and End go to the first and last, and Tab leaves the strip. */
function HistoryStrip({ strip, unused, selected, onPick, refs }: { strip: Strip; unused: LimitsPayload["unused"]; selected: string | null;
  onPick: (key: string) => void; refs: { current: Map<string, HTMLButtonElement> } }) {
  const { bars } = strip, note = stripNote(bars.length, strip.total), sum = stripSummary(strip, unused);
  // The window last focused, by identity: a refresh can add a window and drop the oldest, and an index would then name a neighbour.
  const [active, setActive] = useState<string | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  // A strip too wide for its box opens on its newest bars. The box can have no width at mount (a hidden page), so the scroll
  // waits for the box to get one, once; the user's own scroll, focus or key press settles it first.
  const settled = useRef(false);
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const watch = new ResizeObserver(() => {
      if (settled.current || !el.clientWidth) return;
      settled.current = true;
      el.scrollLeft = el.scrollWidth;
      watch.disconnect();
    });
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  const settle = () => { settled.current = true; };
  // The one tab stop: the bar last focused, else the picked one, else the newest.
  const at = (key: string | null) => (key == null ? -1 : bars.findIndex(h => barKey(h) === key));
  const stop = [at(active), at(selected), bars.length - 1].find(i => i >= 0)!;
  const onKey = (ev: KeyboardEvent) => {
    settle();
    if (modified(ev)) return; // Alt+Left is history: not ours
    const to = ev.key === "ArrowLeft" ? stop - 1 : ev.key === "ArrowRight" ? stop + 1 : ev.key === "Home" ? 0 : ev.key === "End" ? bars.length - 1 : null;
    if (to == null) return;
    ev.preventDefault();
    const el = refs.current.get(barKey(bars[Math.max(0, Math.min(bars.length - 1, to))]!));
    el?.focus({ preventScroll: true });
    el?.scrollIntoView?.({ block: "nearest", inline: "nearest" }); // the strip scrolls, so keep the focused bar in view
  };
  return (
    <div className="hs-row">
      <div className="hs-name">{strip.name}<span className="hs-sum"><span>{sum.text}</span><Toggletip name={`How measured: ${strip.name} unused`} docs="concepts/windows#the-plan-limit-window">{sum.title}</Toggletip></span></div>
      <div className="hs-bars" ref={scroller} onPointerDown={settle} onWheel={settle} onTouchStart={settle} onFocus={settle} role="group" aria-label={`${strip.name}, past windows, oldest first. Left and Right arrow keys move between them.`} onKeyDown={onKey}>
        {bars.map((h, i) => {
          const key = barKey(h), name = barName(h);
          return <button key={key} type="button" className={"hs-bar" + (h.hit ? " hit" : "") + (h.early ? " early" : "") + (h.estimated ? " est" : "")}
            ref={el => { if (el) refs.current.set(key, el); else refs.current.delete(key); }}
            aria-label={name} title={name} aria-pressed={key === selected} tabIndex={i === stop ? 0 : -1}
            onFocus={() => setActive(key)} onClick={() => onPick(key)}>
            <i style={{ height: `${Math.max(MIN_BAR, Math.min(100, h.final))}%` }} />
          </button>;
        })}
      </div>
      {note && <p className="hs-note muted">{note}</p>}
    </div>
  );
}

/** The curve of the picked window, fetched when it is picked: heading, chart and a close button. */
function WindowPanel({ h, onClose }: { h: LimitHistoryRow; onClose: () => void }) {
  const { data, error, loading, retry } = useApi(queries.limitWindow(h));
  const w = useMemo(() => data && closedWindow(h, data.series), [h, data]);
  const notes = windowNotes(h);
  return (
    <section className="panel hs-panel" aria-labelledby="hsTitle">
      <header>
        <div>
          <h3 id="hsTitle">{windowName(h)}{h.plan && <span className="muted"> · {planName(h.plan)}</span>}</h3>
          <p className="muted">{whenDay(h.start)} to {whenDay(h.closed_at)} · <b>{num(h.final)}%</b> used{notes.length > 0 && ` · ${notes.join(" · ")}`}</p>
        </div>
        <button type="button" className="linkish" onClick={onClose}>Close</button>
      </header>
      {error ? <p role="alert">Could not load this window's curve ({error.message}). <button type="button" className="linkish" onClick={retry}>Retry</button></p>
        : w && data ? <><LimitChart w={w} now={null} events={data.events} /><ChartTable><ChartData w={w} now={null} /></ChartTable></>
        : <p className="muted">{loading ? "Loading the curve…" : ""}</p>}
    </section>
  );
}

// The window names its row: the first column is the row header.
const CLOSED_COLUMNS: Column<LimitHistoryRow>[] = [
  { id: "window", header: "Window", cellProps: () => ({ className: "win" }), cell: h => windowName(h) },
  { id: "plan", header: "Plan", cell: h => planName(h.plan) ?? "–" },
  { id: "ended", header: "Ended", cell: h => whenDay(h.closed_at) },
  { id: "final", header: "Final", align: "num", cell: h => <>{num(h.final)}%</> },
  { id: "hit", header: "At 100% for", cell: h => h.hit ? <b className="bad">{h.hit_minutes != null ? span(h.hit_minutes * 60000) : "yes"}</b> : "–" },
  { id: "note", header: "Note", cell: h => <>{h.early && <span>{h.reason?.startsWith("plan change") ? `ended early by a ${h.reason}` : "reset early"}</span>}{h.estimated && <span className="chip est">estimated</span>}</> },
];

/** Past windows: one strip of bars per limit with its unused and hits summary, the range they cover, the picked window's
 *  curve, and the table of closed windows behind a toggle. */
function PastWindows({ d }: { d: LimitsPayload }) {
  const strips = useMemo(() => historyStrips(d.history, d.freshness.map(f => f.provider)), [d.history, d.freshness]);
  const [selected, setSelected] = useState<string | null>(null);
  const refs = useRef(new Map<string, HTMLButtonElement>());
  const pick = strips.flatMap(s => s.bars).find(h => barKey(h) === selected);
  // A range or source that leaves the window out of the strips takes its panel with it (state adjusted while rendering).
  if (selected && !pick) setSelected(null);
  const close = () => { const el = selected ? refs.current.get(selected) : undefined; setSelected(null); el?.focus(); };
  return (
    <section className="panel sect" id="history" aria-labelledby="historyTitle">
      <div className="hs-head">
        <h2 id="historyTitle">Past windows</h2>
        <RangeFilter />
      </div>
      {strips.length > 0 ? <div className="hs">
        <p className="hint">Pick a bar to see a past window. Oldest first.</p>
        {strips.map(s => <HistoryStrip key={s.key} strip={s} unused={d.unused} selected={selected} refs={refs} onPick={k => setSelected(selected === k ? null : k)} />)}
        <ul className="lim-key hs-key" aria-label="Bar key">
          <li><i className="hk hit" />hit its limit</li><li><i className="hk early" />ended early</li><li><i className="hk est" />estimated</li>
        </ul>
        {pick && <WindowPanel key={barKey(pick)} h={pick} onClose={close} />}
      </div> : <p className="empty">No closed windows in this range.</p>}
      {d.history.length > 0 && <ChartTable><Table name="Closed windows" region="scroll tall" rows={d.history} columns={CLOSED_COLUMNS}
        rowId={barKey}
        rowProps={h => barKey(h) === selected ? { className: "sel", "aria-current": true } : {}} /></ChartTable>}
    </section>
  );
}

/** Projects worth a row: those that used a point or more; the rest of each provider's fold into one "smaller projects" row. */
function projectRows(projects: LimitsPayload["value"]["projects"]) {
  const big = projects.filter(p => p.points >= 1), small = new Map<string, typeof projects>();
  for (const p of projects) if (p.points < 1) small.set(p.provider, [...(small.get(p.provider) ?? []), p]);
  // subject: the project a row stands for in the context menu; the folded row is none.
  return [...big.map(p => ({ ...p, key: `${p.provider}-${p.project}`, name: p.project, subject: p.project as string | null })),
    ...[...small.values()].map(ps => ({ ...ps[0]!, key: `${ps[0]!.provider}-smaller`, name: plural(ps.length, "smaller project"), subject: null,
      points: ps.reduce((n, p) => n + p.points, 0), commits: ps.reduce((n, p) => n + p.commits, 0), commits_per_point: null }))];
}

type ProjectRow = ReturnType<typeof projectRows>[number];
const PROJECT_COLUMNS: Column<ProjectRow>[] = [
  { id: "project", header: "Project", cell: p => p.name },
  { id: "limit", header: "Limit", cell: p => windowName(p) },
  { id: "points", header: "Points", align: "num", cell: p => num(p.points, 1) },
  { id: "commits", header: "Commits", align: "num", cell: p => num(p.commits) },
  { id: "perPoint", header: "Commits a point", align: "num", cell: p => num(p.commits_per_point, 2) },
];

function Value({ d, range }: { d: LimitsPayload; range: number }) {
  const v = d.value, over = range ? `the last ${range} days` : "all time";
  return (
    <Drawer id="value" title="What a point buys" description={`Cost, tokens and commits per 1% of a limit, ${over}`}>
      <div className="hint">One point is 1% of a limit, over {over}: the range set in Past windows.<HowMeasured what="what a point buys" docs="concepts/windows#the-plan-limit-window">Cost is
        at API list prices; a model without a price has no points.</HowMeasured></div>
      {v.limits.length ? v.limits.map(l => <div key={`${l.provider}-${l.label}`} className="val">
        <h3>{windowName(l)}: {usd(l.cost_per_point)} a point{l.plan && <span className="muted"> · {planName(l.plan)}{l.past_plan && ", an earlier plan"}</span>}</h3>
        <Table name={`Points by model, ${windowName(l)}`} rows={l.models} columns={MODEL_COLUMNS} rowId={m => m.model} />
      </div>) : <p className="empty">No calibrated limit yet.</p>}
      {v.projects.length > 0 && <div className="val">
        <h3>Commits a point, by project</h3>
        <Table name="Commits a point, by project" rows={projectRows(v.projects)} columns={PROJECT_COLUMNS} rowId={p => p.key} rowProps={p => subjectAttrs("project", p.subject)} />
      </div>}
    </Drawer>
  );
}

/** How the figures are made: the forecast, the cone, the safe pace, the last 24 h line, and what estimates count. */
function HowForecast() {
  return (
    <HowMeasured what="forecasts" docs="reference/glossary#limits">
      <span className="tt-p">Point at a chart or focus it and use the Left and Right arrow keys. Home and End go to the first and last points. Escape clears the reading.</span>
      <span className="tt-p">Forecasts run halfway between your usual pace and the window's own over its last seventh (a weekly window's last day);
        the shaded cone is the likely range and covers both. The dashed straight line runs from now to 100% at the reset: the pace that
        would use the window exactly. A curve steeper than it runs hot. The cone turns amber when its high edge reaches 100% before
        the reset.</span>
      <span className="tt-p">The last 24 h pace line carries your use over the last 24 hours on to the reset.</span>
      <span className="tt-p">Estimates count local agent work only: use elsewhere (claude.ai, Codex cloud) shows up at the next measured reading.</span>
    </HowMeasured>
  );
}

/** Limits (/limits): how much of each provider's plan limits is used, when each runs out or resets, and how past windows
 *  ended. Open windows are account-wide and ignore the range; past windows and value follow it. Limits has no project. */
export function LimitsPage() {
  const [h] = useView();
  const want = limitsView(viewOf(h));
  const url = limitsUrl(want), { data: d, error, loading, retry } = useApi(queries.limits(want), { keepPrevious: true });
  // The payload does not echo its view, so remember the one the data on screen answers.
  const [shown, setShown] = useState(want);
  useEffect(() => { if (d && !loading && !error) setShown(want); }, [d, loading, error, url]); // want is read through url
  const { slow, wrap, retryBtn } = useLanding(d, url, loading, error, ":scope > :is(.lim-grid, .panel, .drawers)");
  // The last 24 h pace is offered while an open window short of its limit has it. A refresh that takes the last one away (it
  // reached its limit) takes the toggle and the line with it, and the toggle starts off if it comes back (state adjusted while rendering).
  const [recent, setRecent] = useState(false), canRecent = !!d?.windows.some(w => hasScenario(w) && !w.at_limit);
  if (recent && d && !canRecent) setRecent(false);
  const showRecent = recent && canRecent;
  // The first load shows the placeholder; the loading look (dimmed figures) belongs to a page that has figures.
  const first = !d && !error;
  return (
    <main id="content" className={"wrap pg-limits" + (slow && !first ? " loading" : "")} ref={wrap} aria-busy={loading || undefined}>
      {first ? <PageSkeleton title="Loading limits…" /> : <header className="top sect" id="overview">
        <div>
          {d ? <Lede d={d} /> : <h1 className="lede" id="lede" tabIndex={-1}>Limits could not be loaded.</h1>}
          {d?.suggestion && <p className="suggest">Send work to <b>{d.suggestion.provider_label}</b>: about {num(d.suggestion.unused_at_reset)}% of
            its {d.suggestion.label} limit would go unused.</p>}
          {d && <Freshness d={d} />}
        </div>
      </header>}
      {error && <div className="banner" role="alert"><b>Could not load limits for {limitsName(want)} ({error.message}).{d ? ` Still showing ${limitsName(shown)}.` : ""}</b>{" "}
        <button type="button" className="linkish" ref={retryBtn} onClick={retry}>Retry</button>{" "}<DocsLink docs="reference/troubleshooting">Troubleshooting</DocsLink></div>}
      <p className="pending">{loading && d ? `Loading limits for ${limitsName(want)}…` : ""}</p>
      {d && <>
        <div className="sect-head sect" id="windows">
          <h2>Open windows</h2>
          <p className="hint">Account-wide usage.<HowForecast /></p>
          {canRecent && <button type="button" className="lim-toggle" aria-pressed={recent} onClick={() => setRecent(!recent)}>Last 24 h pace</button>}
        </div>
        <section className="lim-grid" aria-label="Open windows">
          {d.windows.length ? d.windows.map(w => <WindowCard key={`${w.provider}-${w.limit_id}-${w.scope}`} w={w} d={d} recent={showRecent} />)
            : <p className="empty">No open windows. Limits appear after a Codex session or the first Claude Code or Grok poll.</p>}
        </section>
        <PastWindows d={d} />
        <div className="drawers">
          <Value d={d} range={shown.range} />
        </div>
      </>}
    </main>
  );
}
