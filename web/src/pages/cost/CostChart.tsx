import { Fragment, useCallback, useEffect, useMemo, useRef } from "react";
import type { Source, UsagePayload } from "../../api";
import { useColors } from "../../colors";
import { ChartTable } from "../../components/DataTable";
import { Table, type Column } from "../../components/table/Table";
import { EChart, type Shown } from "../../components/echart/EChart";
import { useZoomReset } from "../../components/echart/zoomReset";
import type { ChartEnv } from "../../components/echart/tokens";
import { big, dayLabel, pct, plural, usd } from "../../format";
import { isOther, KINDS, SCALES, shares, STACKS, STACK_WORD, type CostDay, type Kind, type Stack, type TokenScale } from "./cost";
import { costModel, costOption, SLIDER_ROOM, type CostMetric } from "./costDaily";

export type { CostMetric } from "./costDaily";

const H = 240;

/** A row of the chart's data table: a day and its index in the chart. */
interface TableRow { p: CostDay; i: number }

export interface CostChartProps {
  d: UsagePayload;
  metric: CostMetric;
  onMetric: (m: CostMetric) => void;
  /** Token kinds left out of the tokens chart. */
  hidden: readonly string[];
  onHidden: (ks: string[]) => void;
  /** The tokens chart's scale (each day's volume, or its kinds' shares of the day) and a change of it. */
  scale: TokenScale;
  onScale: (s: TokenScale) => void;
  /** What the cost bars stack by, and a change of it. */
  stack: Stack;
  onStack: (s: Stack) => void;
  /** A project's legend key: filter the page to it ("" clears the filter). */
  onProject: (p: string) => void;
  /** An agent's legend key: filter the page to it ("" clears the filter). */
  onSource: (s: Source | "") => void;
  /** A day was selected (click, or Enter while reading with the arrow keys). */
  onDay: (day: string) => void;
}

const STACK_HINT: Record<Stack, string> = {
  total: "Choose a breakdown to see the day's costs by project, model or agent.",
  project: "The busiest projects have colors. Other groups the rest. Select a key to filter.",
  model: "The costliest models have colors. Other groups the rest.",
  source: "One color per agent. Select a key to filter.",
};

const dayCost = (p: CostDay) => p.unknown ? "Unknown" : usd(p.cost);

const Row = ({ k, v }: { k: Kind; v: string }) => <div className="row"><span><i style={{ background: k.c }} />{k.label}</span><b>{v}</b></div>;

/** Estimated cost per day stacked by project, model or agent (Other in grey), or tokens per day by kind, with a 7-day average line.
 *  The figures and the drawing are costDaily.ts's; this component holds the heading, the switches, the legend, the words of the
 *  reading and the data table, and draws through <EChart>, which owns the keys, the pointer, the tooltip and the readout. */
export function CostChart({ d, metric, onMetric, hidden, onHidden, scale, onScale, stack, onStack, onProject, onSource, onDay }: CostChartProps) {
  const color = useColors();
  const legend = useRef<HTMLDivElement>(null);
  // A project or agent key re-renders the legend for the new view: its first key is the way back.
  const refocus = useRef(false);
  useEffect(() => { if (refocus.current) { refocus.current = false; legend.current?.querySelector("button")?.focus(); } }, [d]);

  // The projects' hues, as costKinds reads them: the page and the nav's status poll set the order, which can come after the
  // payload, so the model is made again then. A new drawing of the same view: the reading and the zoom stay.
  const hues = useMemo(() => [d.project, ...d.by_project.map(p => p.project)], [d]).map(color).join(" ");
  const m = useMemo(() => costModel(d, metric, hidden, stack, scale),
    // hues: a new project order is a new drawing
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [d, metric, hidden, stack, scale, hues]);
  // One function per set of figures: a new one is drawn. Newer data and a hidden kind give one too, in the same view.
  const option = useCallback((env: ChartEnv) => costOption(m, env), [m]);
  const { cost, share, none, kinds, days: pts, totals, showAvg, zoom, avg, live, peak } = m;
  // The view: what the user chose. While it is the same, the reading and the zoom stay on their days through newer data
  // (a background ingest every minute while a session runs) and through a hidden kind. The first day is not in it: the
  // days are the chart's keys, so the reading and the zoom follow their days when the first day moves, later (a rolling
  // range moving on at midnight) or earlier (an all-time view gaining older days).
  const view = [d.range, d.project, d.source, d.automated, metric, stack, scale].join("|");
  // Each day in order, made with the days so that the list keeps its identity while they do.
  const dayKeys = useMemo(() => pts.map(p => p.day), [pts]);
  // "Show all days", while the wrapper reports a zoom (the range moving on at midnight can end it).
  const { ref: box, onZoom, button: showAll } = useZoomReset();
  const readZoom = (s: Shown | null) => (s
    ? `Showing ${dayLabel(pts[s.from]!.day)} to ${dayLabel(pts[s.to]!.day)}, ${s.to - s.from + 1} of ${pts.length} days.`
    : `Showing all ${pts.length} days.`);
  const total = (i: number) => totals[i]!;
  // The readouts and the table read the tokens (pts) and, in Share, each kind's share of them (frac).
  const frac = (p: CostDay, k: Kind) => shares(p.v, kinds)[k.k] ?? 0;
  const fy = cost ? usd : big;
  const pk = peak != null ? pts[peak] : undefined;
  // The data table: a day and its index (for its total and "so far"), paired only; the figures are formatted in the cells, when the table is open.
  const tableRows = useMemo(() => pts.map((p, i): TableRow => ({ p, i })), [pts]);
  const totalOnly = cost && stack === "total";
  const columns = useMemo((): Column<TableRow>[] => [
    { id: "day", header: "Day", cell: ({ p, i }) => `${dayLabel(p.day, true)}${i === live ? " so far" : ""}` },
    ...(totalOnly ? [] : kinds).map((k): Column<TableRow> => ({ id: `kind:${k.k}`, header: k.label, align: "num",
      cell: ({ p, i }) => share ? (totals[i]! ? pct(shares(p.v, kinds)[k.k] ?? 0, 1) : "–") : (cost ? usd : big)(p.v[k.k] ?? 0) })),
    { id: "total", header: "Total", align: "num", cell: ({ p, i }) => cost ? dayCost(p) : big(totals[i]!) },
  ], [kinds, share, cost, totals, live, totalOnly]);
  // Enter or a click on a day lists its sessions. A day with nothing in it has none to list: the activation is declined, and
  // the reading stays open.
  const pick = (i: number) => {
    const p = pts[i];
    if (!p || !(p.cost || total(i) || p.unpriced)) return false;
    onDay(p.day);
    return true;
  };

  // Parts in stack order, top first, as the eye reads the bar; zero parts left out.
  const parts = (p: CostDay) => totalOnly ? [] : kinds.slice().reverse().filter(k => (p.v[k.k] ?? 0) > 0);
  // Other's names (projects or models) of a day: the top three by cost, and how many more follow.
  const topOther = (p: CostDay) => (p.other ?? []).slice(0, 3);
  const moreOther = (p: CostDay) => (p.other?.length ?? 0) - 3;
  const otherSr = (p: CostDay) => {
    const items = topOther(p).map(o => `${o.name} ${usd(o.cost)}`);
    if (moreOther(p) > 0) items.push(`and ${moreOther(p)} more`);
    return items.join(", ");
  };
  const partText = (p: CostDay, k: Kind) => `${k.label} ${usd(p.v[k.k])}${isOther(k) && p.other?.length ? ` (${otherSr(p)})` : ""}`;
  // A key that filters the page: a project's (project stack) or an agent's (agent stack); on: that filter is set, and the key clears it.
  const filterOf = (k: Kind) => k.project ? { name: k.project, all: "projects", on: !!d.project, go: () => onProject(d.project ? "" : k.project!) }
    : k.source ? { name: k.label, all: "agents", on: !!d.source, go: () => onSource(d.source ? "" : k.source!) } : null;
  const soFar = (i: number) => (i === live ? " so far" : "");
  const avgText = (i: number) => (showAvg && avg[i] != null ? `7-day average ${fy(avg[i])}` : "");
  const text = (p: CostDay, i: number) => (cost
    ? `${p.unknown ? "unknown cost" : `${usd(p.cost)} estimated`}${parts(p).length > 1 || p.other?.length ? ` by ${STACK_WORD[stack].noun}: ` + parts(p).map(k => partText(p, k)).join(", ") : ""}${p.unpriced ? `, ${plural(p.unpriced, "unpriced request")}` : ""}`
    : share ? (total(i) ? kinds.map(k => `${k.label} ${pct(frac(p, k), 1)}`).join(", ") + `, total ${big(total(i))}` : "no tokens")
    : kinds.map(k => `${k.label} ${big(p.v[k.k])}`).join(", ") + `, total ${big(total(i))}`) + (avgText(i) ? `. ${avgText(i)}` : "");
  const read = (i: number) => `${dayLabel(pts[i]!.day, true)}${soFar(i)}: ${text(pts[i]!, i)}`;
  const tip = (i: number) => {
    const cur = pts[i]!;
    return <>
      <div className="muted">{dayLabel(cur.day, true)}{soFar(i)}</div>
      {cost ? <>
        {parts(cur).map(k => <Fragment key={k.k}><Row k={k} v={usd(cur.v[k.k])} />
          {isOther(k) && topOther(cur).map(o => <div key={o.name} className="row sub"><span>{o.name}</span><span>{usd(o.cost)}</span></div>)}
          {isOther(k) && moreOther(cur) > 0 && <div className="row sub"><span>{`+ ${moreOther(cur)} more`}</span></div>}
        </Fragment>)}
        <div className={"row" + (parts(cur).length ? " tot" : "")}><span>Total</span><b>{dayCost(cur)}</b></div>
        {cur.unpriced > 0 && <div className="muted">{plural(cur.unpriced, "unpriced request")}</div>}
      </> : <>
        {kinds.slice().reverse().map(k => <Row key={k.k} k={k} v={share ? (total(i) ? pct(frac(cur, k), 1) : "–") : big(cur.v[k.k])} />)}
        <div className="row tot"><span>Total</span><b>{big(total(i))}</b></div>
      </>}
      {avgText(i) && <div className="muted">{avgText(i)}</div>}
    </>;
  };
  const what = cost ? (totalOnly || d.project && stack === "project" ? "Estimated cost" : `Estimated cost by ${STACK_WORD[stack].noun}`) : share ? "Token share by kind" : "Tokens by kind";
  const keys = zoom ? "Use the left and right arrow keys to read each day, Enter to list its sessions, and plus and minus to zoom."
    : "Use the left and right arrow keys to read each day and Enter to list its sessions.";
  const label = !pk ? `${what} per day, no days yet.` : share ? `${what} per day, ${pts.length} days. ${keys}`
    : `${what} per day, ${pts.length} days, peaking at ${fy(total(peak!))} on ${dayLabel(pk.day, true)}${soFar(peak!)}. ${keys}`;

  return (
    <section className="panel sect" id="spend" aria-labelledby="chartTitle">
      <div className="chart-head">
        <div><h2 id="chartTitle">{cost ? `Estimated cost per day${totalOnly || stack === "project" ? "" : ` by ${STACK_WORD[stack].noun}`}` : share ? "Token share per day" : "Tokens per day"}</h2>
          <details className="chart-help">
            <summary className="hint">Chart help</summary>
            <div>{cost ? STACK_HINT[stack] : "Select a kind to hide it. Share compares the mix of tokens."}
              {showAvg && " The 7-day average covers complete days."} Select a day for its sessions. {keys} Home and End jump to the first and last day. Escape ends the reading.</div>
          </details>
        </div>
        <div className="chart-ctl">
          <div className="seg" role="group" aria-label="Chart metric">
            {(["cost", "tokens"] as const).map(m => <button key={m} type="button" aria-pressed={m === metric} onClick={() => onMetric(m)}>{m === "cost" ? "Cost" : "Tokens"}</button>)}
          </div>
          {cost && <>
            <span className="muted" id="stackBy">Stack by</span>
            <div className="seg" role="group" aria-labelledby="stackBy">
              {STACKS.map(x => <button key={x} type="button" aria-pressed={x === stack} onClick={() => onStack(x)}>{STACK_WORD[x].label}</button>)}
            </div>
          </>}
          {!cost && <>
            <span className="muted" id="scaleBy">Scale</span>
            <div className="seg" role="group" aria-labelledby="scaleBy">
              {SCALES.map(x => <button key={x} type="button" aria-pressed={x === scale} onClick={() => onScale(x)}>{x === "share" ? "Share" : "Volume"}</button>)}
            </div>
          </>}
        </div>
      </div>
      {/* Cost: a project's or an agent's key filters the page to it (again to clear); models, Other and the average line are keys only. Tokens: each kind toggles. */}
      <div className="legend" ref={legend}>
        {cost ? !totalOnly && kinds.map(k => { const f = filterOf(k);
          return f
            ? <button key={k.k} type="button" className="proj" title={f.on ? `Show all ${f.all}` : `Filter to ${f.name}`}
              aria-current={f.on ? "true" : undefined} aria-label={f.on ? `${f.name}, show all ${f.all}` : undefined}
              onClick={() => { refocus.current = true; f.go(); }}>
              <i style={{ background: k.c }} /><span>{k.label}</span>{f.on ? " ✕" : ""}</button>
            : <span key={k.k} className="key"><i style={{ background: k.c }} />{k.label}</span>; })
          : KINDS.map(k => <button key={k.k} type="button" aria-pressed={!hidden.includes(k.k)}
            onClick={() => onHidden(hidden.includes(k.k) ? hidden.filter(x => x !== k.k) : [...hidden, k.k])}><i style={{ background: k.c }} />{k.label}</button>)}
        {showAvg && !none && <span className="key"><i className="line" />7-day average</span>}
        {pts.length > 0 && !none && <span className="key"><i className="hatch" />Today so far</span>}
        {!none && showAll("Show all days")}
      </div>
      {none && <div className="empty all-hidden" role="status">All token kinds are hidden.{" "}
        <button type="button" className="linkish" onClick={() => onHidden([])}>Show every kind</button></div>}
      <EChart ref={box} label={label} hidden={none} height={H + (zoom ? SLIDER_ROOM : 0)} option={option} view={view} points={pts.length} pointKeys={dayKeys} tip={tip} read={read}
        onActivate={pick} zoom={zoom} onZoom={onZoom} readZoom={readZoom} />
      {/* The chart's text alternative: a figure per day and series in the current stacking, in the chart's units. */}
      {!none && <ChartTable><Table name={`${what} per day`} region="scroll tall" rows={tableRows} columns={columns} rowId={r => r.p.day} /></ChartTable>}
    </section>
  );
}
