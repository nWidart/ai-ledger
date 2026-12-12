import { useMemo, useState } from "react";
import { agentName } from "../../components/Filters";
import { HowMeasured } from "../../components/HowMeasured";
import { subjectAttrs } from "../../components/menu/subject";
import { Table, type Column, type RowAttrs } from "../../components/table/Table";
import { dur, num as fmt, plural, when } from "../../format";
import { go } from "../../url";
import { useErrors } from "./context";
import { beforeAfter, isNoise, yearLabel, type Group } from "./model";
import { viewLink } from "./view";

type Result = ReturnType<typeof beforeAfter>;
interface Score {
  c: string; name: string; when: string; result: Result;
  open: (() => void) | null; compare: () => void; expanded: boolean;
}
const pct = (r: number | null) => r == null ? "–" : fmt(r, 2) + "%";
const SCORE: Column<Score>[] = [
  { id: "type", header: "Type", cell: r => <>{r.open ? <button type="button" className="linkbtn" data-c={r.c} onClick={r.open}>{r.name}</button> : r.name}
    <span className="muted xs"> · {r.when}</span>
    <button type="button" className="linkbtn compare" aria-expanded={r.expanded} aria-label={`Compare periods for ${r.name}`} onClick={r.compare}>Compare</button></> },
  { id: "before", header: "Before", align: "num", cell: r => pct(r.result.before.r) },
  { id: "after", header: "After", align: "num", cell: r => pct(r.result.after.r) },
  { id: "result", header: "Result", cell: r => <span className={"out " + r.result.verdict[1]}>{r.result.verdict[0]}</span> },
];
const scoreRow = (r: Score): RowAttrs => ({ "data-c": r.c, ...subjectAttrs("category", r.open ? r.c : null) });

/** Keep every marker inspectable, even if its errors are outside the current chart or muted. */
export function Scorecard() {
  const { m, v, vt, fixes, pick, after } = useErrors();
  const [selected, setSelected] = useState<string | null>(null);
  const scores = useMemo(() => Object.entries(fixes)
    .sort(([a, x], [b, y]) => y.localeCompare(x) || a.localeCompare(b))
    .map(([c, day]) => ({ c, name: m.cats[c]?.label ?? c, when: yearLabel(m, day), result: beforeAfter(m, v, c, day) })),
  [m, fixes, v]);
  if (!scores.length) return null;
  const rows = scores.map((s): Score => ({
    ...s, open: vt.counts[s.c] ? () => pick(s.c, true) : null, expanded: selected === s.c,
    compare: () => {
      setSelected(selected === s.c ? null : s.c);
      if (selected !== s.c) after(() => document.getElementById("fixOutcome")?.focus());
    },
  }));
  const shown = rows.find(row => row.expanded);
  return <section className="score" id="scorecard" aria-labelledby="scoreTitle">
    <h3 className="subh" id="scoreTitle">Applied fixes</h3>
    <p className="why tight">Error rates over equal periods. A change alone cannot show what caused it.</p>
    <Table name="Applied fixes" region="sscroll" rows={rows} columns={SCORE} rowId={r => r.c} rowProps={scoreRow} />
    {shown && <Comparison key={shown.c} result={shown.result} name={`${shown.name} · ${shown.when}`} />}
  </section>;
}

export function FixResult({ cat, fixDay }: { cat: string; fixDay: string }) {
  const { m, v } = useErrors();
  const result = useMemo(() => beforeAfter(m, v, cat, fixDay), [m, v, cat, fixDay]);
  return <Comparison result={result} />;
}

function Comparison({ result, name }: { result: Result; name?: string }) {
  const { m, v } = useErrors(), { days, before, after, why, verdict } = result;
  const scope = [v.project || "All projects", v.source && agentName(v.source), !v.sub && "without subagents"].filter(Boolean).join(" · ");
  return <section className="outcome" aria-labelledby="fixOutcome">
    <h3 className="subh" id="fixOutcome" tabIndex={-1}>Did the fix help?{name && ` · ${name}`}</h3>
    <p className="fixout"><span className={"out " + verdict[1]}>{verdict[0]}</span>{" "}
      {why ?? "A change in rate alone cannot show what caused it."}</p>
    <div className="muted xs">{days > 0 && `${plural(days, "day")} each side · `}{scope}
      <HowMeasured what="fix outcomes">Up to 14 complete days on each side, skipping the marked day and today. Calls and failures count on the day the call started. The range, selected bucket and tool do not apply.
        Each side needs 200 calls, with at least 5 errors before and enough calls after to expect 5 at the earlier rate.
        Repeated means at least two failures in one incident during the period. Time lost counts each incident in full.</HowMeasured>
    </div>
    {days > 0 && <div className="ba">{[before, after].map(s =>
      <div key={s.name}>
        <b>{s.name}</b>
        <div className="l">{yearLabel(m, s.from)}{s.from !== s.to && ` – ${yearLabel(m, s.to)}`}</div>
        <div className="v">{pct(s.r)}</div>
        <div className="l">{plural(s.e, "error")} · {plural(s.c, "call")}</div>
        <div className="l">{plural(s.groups.length, "incident")} · {fmt(s.repeated)} repeated</div>
        <div className="l">{dur(s.lost / 1000)} lost in retries</div>
        {s.groups.length > 0 && <IncidentLinks key={s.from + s.to} groups={s.groups} side={s.name} />}
      </div>
    )}</div>}
  </section>;
}

/** Each entry opens one failure in its original incident, including when outside the page's range.
 *  Use the existing example permalink so Back, copy link and open in a new tab work as elsewhere. */
function IncidentLinks({ groups, side }: { groups: Group[]; side: string }) {
  const { m, v, setMode, setQ, openInc, after } = useErrors();
  const [shown, setShown] = useState(10);
  return <details className="period-links">
    <summary>View incidents<span className="sr"> {side.toLowerCase()} the fix</span></summary>
    {groups.slice(0, shown).map(g => {
      const e = g.errs[0]!;
      const href = viewLink({ ...v, range: 0, noise: v.noise && !isNoise(m, e.c) }, e.id);
      return <a key={g.i} href={href} onClick={ev => {
        if (ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return;
        ev.preventDefault();
        setQ("");
        setMode("inc");
        openInc.add(g.i);
        go(href);
        after(() => document.getElementById("ex-" + e.id)?.focus());
      }}>{when(e.ts)} · {g.p} · {g.t} · {plural(g.errs.length, "failure")}</a>;
    })}
    {groups.length > shown && <button type="button" onClick={() => setShown(shown + 10)}>Show more incidents</button>}
  </details>;
}
