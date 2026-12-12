import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import type { LiveEvent, LiveSession, LiveToolEvent } from "../../api";
import { big, plural, usd } from "../../format";
import { sessionLink } from "../../components/sheets/session";
import { elapsed, isRow, isTool, labelOf, likelyWaiting, passes, shortName, since, streamRows, type LaneChoices, type LiveLane, type Reveal, type StreamFilters, type StreamRow } from "./live";
import { Markdown } from "./Markdown";

const CLOCK = { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false } as const;
// One formatter each, built once: a formatter is costly to make and every row asks for one.
const CLOCK_FMT = new Intl.DateTimeFormat(undefined, CLOCK), DATED_FMT = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", ...CLOCK });
/** The key of the reader's day at `now`, taken once per render of the stream and compared by every row. */
const dayKey = (now: number) => new Date(now).toDateString();
/** An event's time on the reader's clock, with its date when the event is not from the day `today` names: "Nov 9, 14:03:12". */
const dated = (ts: string | null | undefined, today: string) => !!ts && new Date(ts).toDateString() !== today;
const time = (ts: string | null | undefined, today: string) => {
  if (!ts) return "";
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return "";
  return d.toDateString() !== today ? DATED_FMT.format(d) : CLOCK_FMT.format(d);
};

type Mark = RefObject<HTMLDivElement | null> | undefined;
type Toggle = (k: string) => void;

function ToolRow({ e, now, today, text, open, toggle }: { e: LiveToolEvent; now: number | undefined; today: string; text: boolean; open: boolean; toggle: Toggle }) {
  const running = e.end == null, took = running ? since(e.start, now!) : since(e.start, Date.parse(e.end!));
  const waiting = running && likelyWaiting(e.tool, e.long, took), label = labelOf(e);
  const cls = ["tool", running && "running", waiting && "waiting", e.failed && "failed"].filter(Boolean).join(" ");
  const result = running ? <span className="spin" role="img" aria-label="running" /> : e.failed
    ? <span className="bad" role="img" aria-label="failed">✕</span> : <span className="ok" role="img" aria-label="passed">✓</span>;
  return <>
    <button type="button" className={cls} data-call={e.id} aria-expanded={open} onClick={() => toggle(e.key)} title={label ? e.summary : undefined}>
      <span className="nm" title={e.tool}>{shortName(e.tool)}</span>
      {label ? <span className="sum said">{label}</span> : <span className="sum">{e.summary}</span>}
      <span className="dur">{elapsed(took)}</span><span className="res">{result}</span>
    </button>
    {open && <div className="detail">
      <dl>
        {label && <><dt>description</dt><dd>{label}</dd></>}
        <dt>input</dt><dd><code>{e.summary || "–"}</code></dd>
        <dt>started</dt><dd>{time(e.start, today)}</dd>
        {e.failed && <><dt>error</dt><dd className="bad"><code>{e.error}</code></dd></>}
        <dt>result</dt><dd>{running ? <span className="muted">running…</span> : text && e.output != null
          ? <pre>{e.output}{e.cut ? "\n…" : ""}</pre>
          : <span className="redacted">{plural(e.chars, "character")}{text ? "" : " · turn on Full text to read it"}</span>}</dd>
      </dl>
      {waiting && <p className="hint">Inferred: the transcript records no permission prompt. A shell call this slow is often waiting on one.</p>}
    </div>}
  </>;
}

function Said({ e, text }: { e: Extract<LiveEvent, { k: "prompt" | "reply" }>; text: boolean }) {
  return <div className={e.k}>
    <div className="lbl">{e.k === "prompt" ? "Prompt" : "Reply"}</div>
    {text && e.text != null ? <Markdown text={e.text} /> : <div className="redacted">{plural(e.words, "word")}{text ? "" : " · turn on Full text to read it"}</div>}
  </div>;
}

/** The clock a row needs: only a call with no result shows a running duration, so only it takes `now`. Every other row
 *  gets undefined, and its props stay the same from one tick to the next. */
const clockOf = (e: LiveEvent, now: number | undefined) => (e.k === "tool" && e.end == null ? now : undefined);

/** One row of the stream: a main-thread event, or a lane's call. Memoized: a tick re-renders only the rows that run, and
 *  a prompt's or a reply's Markdown is parsed again only when its row's props change. */
const Ev = memo(function Ev({ e, today, now, text, open, toggle, mark }: {
  e: LiveEvent; today: string; now: number | undefined; text: boolean; open: boolean; toggle: Toggle; mark: Mark;
}) {
  switch (e.k) {
    case "prompt": case "reply":
      return <div className={"ev" + (e.k === "prompt" ? " turn" : "")} ref={mark}><span className="t">{time(e.ts, today)}</span><Said e={e} text={text} /></div>;
    case "tool":
      return <div className="ev" ref={mark}><span className="t">{time(e.ts, today)}</span>
        <div><ToolRow e={e} now={now} today={today} text={text} open={open} toggle={toggle} /></div></div>;
    case "compaction":
      return <div className="compact" ref={mark}><span>context compacted{e.pre ? ` at ${big(e.pre)} tokens` : ""}</span></div>;
    case "interrupt":
      return <div className="ev" ref={mark}><span className="t">{time(e.ts, today)}</span><span className="note">interrupted by you</span></div>;
    default:
      return null;
  }
});

/** Tool rows a running lane shows, unless the user asks for all of them. */
const LAST = 5;
/** The count of new events changes at most this often, so a busy stream is not read out arrival by arrival. */
const NEWS_MS = 5000;
/** Follow: the room left around a row scrolled into view. */
const PAD = 8;
/** How far a box can scroll: another reach means the box or what it draws changed size. */
const reachOf = (el: HTMLElement) => el.scrollHeight - el.clientHeight;
/** Follow: how near its foot, in px, a box counts as at its foot (a zoomed page scrolls by fractions of a px). */
const FOOT = 2;

/** A lane as drawn: hidden by the filters, folded or not, its tool rows the filters leave, and those it shows (the last
 *  LAST when cut). ticks: something in it shows a running duration, so it needs `now`. */
interface LaneView { hidden: boolean; folded: boolean; tools: LiveToolEvent[]; shown: LiveToolEvent[]; cut: boolean; ticks: boolean }

const Lane = memo(function Lane({ lane, fig, v, now, today, text, open, toggle, fold, all, target, newest }: {
  lane: LiveLane; fig: LiveSession["lanes"][string] | undefined; v: LaneView; now: number | undefined; today: string; text: boolean; open: ReadonlySet<string>;
  toggle: Toggle; fold: (id: string, folded: boolean) => void; all: (id: string) => void; target: string; newest: RefObject<HTMLDivElement | null>;
}) {
  const took = since(lane.start, lane.done && lane.end ? Date.parse(lane.end) : now!);
  return <div className="lane">
    <button type="button" className="lane-head" data-lane={lane.id} aria-expanded={!v.folded} onClick={() => fold(lane.id, !v.folded)}>
      <span aria-hidden="true">{v.folded ? "▸" : "▾"}</span> <b>{lane.name}</b>{" "}
      {lane.description && <><span className="desc">{lane.description}</span>{" "}</>}
      <span className="muted">{plural(lane.tools, "tool")}{lane.errors > 0 && <> · <span className="bad">{plural(lane.errors, "error")}</span></>}
        {" · "}{elapsed(took)}{fig?.model ? ` · ${fig.model}` : ""}{fig?.cost != null ? ` · ${usd(fig.cost)}` : ""}</span>{" "}
      {lane.running || !lane.done && lane.parent ? <span className="spin" role="img" aria-label="running" /> : lane.done ? <span className="ok" role="img" aria-label="done">✓</span> : null}
    </button>
    {!v.folded && !lane.done && v.tools.length > LAST && <button type="button" className="more" onClick={() => all(lane.id)}>
      {v.cut ? `Show all ${v.tools.length} rows` : `Show last ${LAST}`}</button>}
    {v.shown.map(e => <Ev key={e.key} e={e} today={today} now={clockOf(e, now)} text={text} open={open.has(e.key)} toggle={toggle}
      mark={e.key === target ? newest : undefined} />)}
  </div>;
});

/** The latest visible event can be inside an earlier lane. If the last row has no
 *  timestamp, follow it as the end of the stream. */
function followTarget(rows: StreamRow[], views: Map<string, LaneView>, f: StreamFilters) {
  let latest: LiveEvent | LiveLane | undefined, last: typeof latest, at = -Infinity, timed = true;
  const see = (row: LiveEvent | LiveLane) => {
    const ts = "k" in row ? row.ts : row.end, t = ts ? Date.parse(ts) : NaN;
    last = row;
    timed = !Number.isNaN(t);
    if (t >= at) { at = t; latest = row; }
  };
  for (const r of rows) {
    if (r.kind === "event") { if (isRow(r.e) && passes(r.e, f)) see(r.e); continue; }
    const v = views.get(r.lane.id)!;
    if (v.hidden) continue;
    if (!v.shown.length) see(r.lane);
    for (const e of v.shown) see(e);
  }
  if (!timed) latest = last;
  const target = !latest ? "" : "k" in latest ? latest.key : "lane:" + latest.id;
  return { target, latest, foot: latest === last };
}

/** A quiet phone summary of the same visible row Follow tracks. Keep message bodies in the log. */
function Latest({ row, today }: { row: LiveEvent | LiveLane; today: string }) {
  const ts = "k" in row ? row.ts : row.end;
  const summary = !("k" in row) ? <>{row.name} · {plural(row.tools, "tool")}{row.done && " · done"}</>
    : row.k === "tool" ? <><b>{shortName(row.tool)}</b> {row.failed ? <strong className="bad">failed</strong> : row.end ? "passed" : "running"} · {labelOf(row) || row.summary}</>
    : row.k === "prompt" || row.k === "reply" ? <>{row.k === "prompt" ? "Prompt" : "Reply"} · {plural(row.words, "word")}</>
    : row.k === "compaction" ? "Context compacted" : "Interrupted by you";
  return <p className="latest"><span>Latest {time(ts, today)}</span><span>{summary}</span></p>;
}

/** The selected session's events, newest at the bottom, under the filters' bar. Follow keeps the newest event in view,
 *  wherever it stands; scrolling or opening a row turns it off, and Jump to latest, or the user scrolling down to the
 *  stream's foot, turns it back on. A finished lane is folded and a running one shows its last LAST rows, until the user
 *  chooses otherwise. The filters leave rows out of what is drawn: a lane with no row left is hidden, and Failed calls
 *  only opens the lanes it finds rows in. */
export function Stream({ s, now, text, follow, setFollow, filters: f, setFilters, choices: c, setChoices, sheet, preview, reveal, revealed }: {
  s: LiveSession; now: number; text: boolean; follow: boolean; setFollow: (on: boolean) => void;
  filters: StreamFilters; setFilters: (f: StreamFilters) => void; choices: LaneChoices; setChoices: (c: LaneChoices) => void;
  /** The href of a link that opens this session's sheet over Live. */
  sheet: string;
  preview?: boolean;
  /** What a Tree node asked to show, taken once: the lane's header or the call's row is scrolled into view and focused, and
   *  revealed(true) told; with none among the rows drawn (no lane or call, or one older than the events held), revealed(false). */
  reveal?: Reveal | null; revealed?: (found: boolean) => void;
}) {
  const box = useRef<HTMLDivElement>(null), drawn = useRef<HTMLDivElement>(null), newest = useRef<HTMLDivElement>(null);
  // Where the box last stood, and its reach there: where place put it, or where the last scroll event found it.
  const put = useRef({ top: 0, reach: 0 });
  const [open, setOpen] = useState(() => new Set<string>());
  // The events held when Follow last turned off, by key, whichever way it turned off (a scroll, an opened row, the Follow
  // checkbox): the events not in it are the new ones. By key, not by count: at the buffer's cap a new event drops the oldest
  // and the count stays the same. null while Follow is on. Set while rendering, so the first render without Follow has it.
  const keysOf = (events: readonly LiveEvent[]): ReadonlySet<string> => new Set(events.map(e => e.key));
  const [seen, setSeen] = useState<ReadonlySet<string> | null>(() => (follow ? null : keysOf(s.events))), [wasFollow, setWasFollow] = useState(follow);
  if (wasFollow !== follow) { setWasFollow(follow); setSeen(follow ? null : keysOf(s.events)); }
  // What the stable handlers below read, so the rows they reach keep the same props from one render to the next.
  const cur = useRef({ c, setChoices, follow, setFollow });
  cur.current = { c, setChoices, follow, setFollow };
  const today = dayKey(now), wide = useMemo(() => s.events.some(e => dated(e.ts, today)), [s.events, today]);
  const rows = useMemo(() => streamRows(s.events), [s.events]);
  // Everything the rows draw that no tick changes: it is worked out again only when the events, the filters or the
  // user's choices change, not on each second of the clock.
  const { views, target, latest, foot, held, hidden } = useMemo(() => {
    const filtered = f.errors || f.main || f.quiet;
    const view = (lane: LiveLane, events: LiveEvent[]): LaneView => {
      const tools = events.filter(isTool).filter(e => passes(e, f));
      const folded = c.folds.get(lane.id) ?? (lane.done && !f.errors); // the user's fold outlives the lane's end, and the filter
      const cut = !lane.done && !c.whole.has(lane.id) && tools.length > LAST;
      const shown = folded ? [] : cut ? tools.slice(-LAST) : tools;
      return { hidden: filtered && !tools.length, folded, tools, cut, shown, ticks: !(lane.done && lane.end) || shown.some(e => e.end == null) };
    };
    const views = new Map(rows.flatMap(r => (r.kind === "lane" ? [[r.lane.id, view(r.lane, r.events)] as const] : [])));
    const held = s.events.filter(isRow);
    return { views, ...followTarget(rows, views, f), held, hidden: held.filter(e => !passes(e, f)).length };
  }, [rows, s.events, f, c]);
  const mark = (key: string) => (key === target ? newest : undefined);
  const toggle = useCallback((k: string) => {
    setOpen(o => { const n = new Set(o); if (!n.delete(k)) n.add(k); return n; });
    const { follow, setFollow } = cur.current;
    if (follow) setFollow(false);
  }, []);
  const fold = useCallback((id: string, folded: boolean) => {
    const { c, setChoices } = cur.current;
    setChoices({ ...c, folds: new Map(c.folds).set(id, folded) });
  }, []);
  const all = useCallback((id: string) => { // asking for every row is opening the lane: it stays open when it finishes
    const { c, setChoices } = cur.current, whole = new Set(c.whole);
    if (!whole.delete(id)) whole.add(id);
    setChoices({ folds: new Map(c.folds).set(id, false), whole });
  }, []);
  // Follow's place for the box: its foot when the newest row ends the stream, else just far enough to show that row
  // whole. A row too tall for the box shows from its top, wherever the box stands: a second call then moves nothing.
  // With Follow off it moves nothing. Either way it notes where the box stands, and the reach the box has there, for
  // onScroll: with Follow off too, so that the user's next scroll is measured against the box as it is now, after new
  // rows or a resize, and one jump to the new foot (End, the scrollbar, a flick) turns Follow on.
  const place = useCallback(() => {
    const el = box.current, row = newest.current;
    if (!el) return;
    if (follow && (!row || foot)) el.scrollTop = el.scrollHeight;
    else if (follow) {
      const r = row!.getBoundingClientRect(), top = r.top - el.getBoundingClientRect().top + el.scrollTop, bottom = top + r.height;
      if (top < el.scrollTop || r.height + PAD > el.clientHeight) el.scrollTop = top - PAD;
      else if (bottom > el.scrollTop + el.clientHeight) el.scrollTop = bottom + PAD - el.clientHeight;
    }
    put.current = { top: el.scrollTop, reach: reachOf(el) };
  }, [follow, foot]);
  // The events that came since Follow turned off, and how many of them are rows.
  const { newer, fresh } = useMemo(() => {
    if (follow || !seen) return { newer: false, fresh: 0 };
    const added = s.events.filter(e => !seen.has(e.key));
    return { newer: added.length > 0, fresh: added.filter(isRow).length };
  }, [follow, seen, s.events]);
  // The box takes its place when what it draws changes (the rows, an open row, the text, the date column, the jump
  // button), not on each tick of the clock, which moves no row; and whenever the box or what it draws changes size with
  // no render: a web font that loads, a window resized, a row that wraps anew, a duration that grows a digit.
  useLayoutEffect(place, [place, views, target, open, text, wide, newer, s.truncated, s.state.kind]);
  useLayoutEffect(() => {
    const ro = new ResizeObserver(place);
    ro.observe(box.current!);
    ro.observe(drawn.current!);
    return () => ro.disconnect();
  }, [place]);
  // A Tree node's lane or call, after place has put the box where Follow wants it: the page turns Follow off when found.
  useLayoutEffect(() => {
    if (!reveal) return;
    const el = [...drawn.current!.querySelectorAll<HTMLElement>(reveal.lane ? "[data-lane]" : "[data-call]")]
      .find(b => (reveal.lane ? b.dataset.lane === reveal.lane : b.dataset.call === reveal.call));
    el?.scrollIntoView?.({ block: "nearest" });
    el?.focus({ preventScroll: true });
    revealed?.(!!el);
  }, [reveal, revealed]);
  // A scroll is the user's when it moves the box from where it last stood while the box keeps the reach it had there.
  // With another reach, the box or its rows changed size and the browser moved the box, to keep it in bounds or on the
  // row it showed: with Follow on, place sets it right, before the scroll event or after it. The user's scroll turns
  // Follow off, or, with Follow off, back on when it goes down to the foot. Turning Follow off at the foot leaves it
  // off: only a later scroll down that reaches the foot turns it on.
  const onScroll = () => {
    const el = box.current!, { top, reach } = put.current, now = { top: el.scrollTop, reach: reachOf(el) };
    put.current = now;
    if (now.reach !== reach) return;
    if (follow ? Math.abs(now.top - top) > 1 : now.top > top && now.reach - now.top <= FOOT) setFollow(!follow);
  };
  // One polite status, shown beside Jump to latest, for the rows that came while Follow is off (the stream itself is a log that
  // stays silent). It takes the count at once, then at most once every NEWS_MS: a count that changes sooner waits for the rest
  // of the interval. told is the count it shows, toldAt when it took it; Follow on empties it.
  const [told, setTold] = useState(0), toldAt = useRef(-Infinity);
  if (!fresh && told) setTold(0); // set while rendering, so the next count starts from none
  useEffect(() => {
    if (!fresh) { toldAt.current = -Infinity; return; }
    const t = setTimeout(() => { toldAt.current = Date.now(); setTold(fresh); }, Math.max(0, toldAt.current + NEWS_MS - Date.now()));
    return () => clearTimeout(t);
  }, [fresh]);
  const said = fresh && told ? plural(told, "new event") : "";
  return <>
    {preview && latest && <Latest row={latest} today={today} />}
    <div className="stream-filters" role="group" aria-label="Stream filters">
      <label className="chk"><input type="checkbox" checked={f.errors} onChange={e => setFilters({ ...f, errors: e.target.checked })} /> Failed calls only{s.errors > 0 ? ` (${s.errors})` : ""}</label>
      <label className="chk"><input type="checkbox" checked={f.main} onChange={e => setFilters({ ...f, main: e.target.checked })} /> Main thread only</label>
      <label className="chk"><input type="checkbox" checked={f.quiet} onChange={e => setFilters({ ...f, quiet: e.target.checked })} /> Hide read-only</label>
      {hidden > 0 && <span className="hid muted">{plural(hidden, "row")} hidden</span>}
    </div>
    <div className={"stream" + (wide ? " dated" : "")} ref={box} onScroll={onScroll} tabIndex={0} role="log" aria-live="off" aria-label="Session events"><div ref={drawn}>
      {s.truncated && <p className="older muted">Older events are not shown. The <a href={sheet} {...sessionLink(s.session_id)}>session sheet</a> has
        the whole session.</p>}
      {rows.map(r => {
        if (r.kind === "lane") {
          const id = r.lane.id, v = views.get(id)!;
          if (v.hidden) return null;
          return <div className="ev" key={"lane:" + id} ref={mark("lane:" + id)}><span className="t">{time(r.lane.start, today)}</span>
            <Lane lane={r.lane} fig={Object.hasOwn(s.lanes, id) ? s.lanes[id] : undefined} v={v} now={v.ticks ? now : undefined} today={today} text={text} open={open} toggle={toggle}
              target={target} newest={newest} fold={fold} all={all} /></div>;
        }
        const e = r.e;
        if (!passes(e, f)) return null;
        return <Ev key={e.key} e={e} today={today} now={clockOf(e, now)} text={text} open={open.has(e.key)} toggle={toggle} mark={mark(e.key)} />;
      })}
      {hidden > 0 && hidden === held.length && <p className="older muted">{f.errors && !held.some(e => isTool(e) && e.failed)
        ? "No failed calls in the events held." : "The filters hide every row."}</p>}
      {s.state.kind === "you" && <div className="ev"><span className="t" /><span className="note">waiting for your next prompt</span></div>}
      {/* Always drawn, so the status is in place before it first speaks; its own politeness inside the silent log. */}
      <div className="news">
        {newer && <button type="button" className="jump" onClick={() => setFollow(true)}>Jump to latest ↓</button>}
        <span className="news-n" role="status" aria-live="polite">{said}</span>
      </div>
    </div></div>
  </>;
}
