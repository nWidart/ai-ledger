import type { ModelPoint } from "../../api";
import { pct } from "../../format";
import { setSearch } from "../../url";
import { color, format, keyOf, label, sample, shortName } from "./display";
import type { Selection } from "./search";
import type { Pick } from "./Compare";

export function absentLabel(key: string) {
  try {
    const parts: unknown = JSON.parse(key);
    if (Array.isArray(parts) && parts.every(p => typeof p === "string")) return parts.filter(Boolean).join(" · ");
  } catch { /* A hand-edited link can have a plain name. */ }
  return key;
}

export function Pair({ groups, rows, selection, pick }: { groups: ModelPoint[]; rows: ModelPoint[]; selection: Selection; pick: Pick }) {
  const { left, right, metric } = selection;
  const keys = groups.map(keyOf);
  const a = left || keys.find(k => k !== right) || "";
  const b = right || keys.find(k => k !== a) || "";
  const chooser = (first: boolean) => {
    const value = first ? a : b;
    return <label>{first ? "First" : "Second"} <select value={value}
      onChange={e => setSearch(first ? { left: e.target.value, right: b } : { left: a, right: e.target.value })}>
      {!keys.includes(value) && <option value={value}>{value ? absentLabel(value) + " · no data" : "Choose another model"}</option>}
      {groups.map(p => <option key={keyOf(p)} value={keyOf(p)} disabled={keyOf(p) === (first ? b : a)}>{label(p)}</option>)}
    </select></label>;
  };
  const leftPoint = groups.find(p => keyOf(p) === a), rightPoint = groups.find(p => keyOf(p) === b);
  const ceiling = Math.max(leftPoint?.p90 ?? leftPoint?.value ?? 0, rightPoint?.p90 ?? rightPoint?.value ?? 0) || 1;
  const cell = (p?: ModelPoint) => p ? <><button type="button" className="linkish" disabled={!p.n} onClick={() => pick(p)}>
    {format(metric, p.value)}</button>{p.p90 != null && <small>p90 {format(metric, p.p90)}</small>}<small>{sample(p)}</small></> : "No data";
  const line = (workload: string | null) => {
    const pair = rows.filter(p => !p.day && p.workload === workload);
    const x = pair.find(p => keyOf(p) === a), y = pair.find(p => keyOf(p) === b);
    const diff = x?.value == null || y?.value == null ? null : y.value - x.value;
    return <tr key={workload ?? ""}><th scope="row">{workload ?? "Selection"}</th><td>{cell(x)}</td><td>{cell(y)}</td>
      <td>{diff != null && diff > 0 && "+"}{format(metric, diff)}</td><td>{diff != null && x?.value ? pct(diff / x.value, 1) : "–"}</td></tr>;
  };
  return <>
    <div className="model-controls">{chooser(true)}{chooser(false)}</div>
    {a !== b && leftPoint && rightPoint && <div className="model-duel">
      {[leftPoint, rightPoint].map(p => <button key={keyOf(p)} type="button" disabled={!p.n} onClick={() => pick(p)}>
        {shortName(p)}<strong>{format(metric, p.value)}</strong>
        <span className="model-track" style={{color: color(p)}}>
          {p.p90 != null && <i style={{ width: p.p90 / ceiling * 100 + "%", opacity: .24 }} />}
          <i style={{ width: (p.value ?? 0) / ceiling * 100 + "%" }} />
        </span>
        {p.p90 != null && <span>p90 {format(metric, p.p90)}</span>}
        <small>{sample(p)}</small>
      </button>)}
    </div>}
    {!a || !b || a === b ? <p>Choose two distinct models or split by effort to compare settings.</p> :
      <div className="model-scroll"><table aria-label="Head to head"><thead><tr><th>Workload</th><th>First</th><th>Second</th>
        <th>Second − first</th><th>Change</th></tr></thead><tbody>{line(null)}
        {[...new Set(rows.map(p => p.workload))].map(w => w && !selection.workload && line(w))}</tbody></table></div>}
  </>;
}
