import { useState } from "react";
import type { ModelPoint } from "../../api";
import { dayLabel, pct } from "../../format";
import { setSearch } from "../../url";
import { color, format, keyOf, label, sample, shortName } from "./display";
import { metrics, type Metric, type Selection } from "./search";
import type { Pick } from "./Compare";

function absentLabel(key: string) {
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
  const ceiling = Math.max(leftPoint?.value ?? 0, rightPoint?.value ?? 0) || 1;
  const cell = (p?: ModelPoint) => p ? <><button type="button" className="linkish" disabled={!p.n} onClick={() => pick(p)}>
    {format(metric, p.value)}</button><small>{sample(p)}</small></> : "No data";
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
        <span className="model-track" style={{color: color(p)}}><i style={{width: (p.value ?? 0)/ceiling*100+"%"}} /></span>
        <small>{sample(p)}</small>
      </button>)}
    </div>}
    {!a || !b || a === b ? <p>Choose two distinct models or split by effort to compare settings.</p> :
      <div className="model-scroll"><table aria-label="Head to head"><thead><tr><th>Workload</th><th>First</th><th>Second</th>
        <th>Second − first</th><th>Change</th></tr></thead><tbody>{line(null)}
        {[...new Set(rows.map(p => p.workload))].map(w => w && !selection.workload && line(w))}</tbody></table></div>}
  </>;
}

const dayMs = 86400000;
export function Trends({ rows, metric, pick }: { rows: ModelPoint[]; metric: Metric; pick: Pick }) {
  const daily = rows.filter(p => p.day).sort((a,b) => a.day!.localeCompare(b.day!));
  const totals = new Map<string, number>();
  for (const p of daily) totals.set(p.day!, (totals.get(p.day!) ?? 0) + p.eligible);
  const first = Date.parse(daily[0]!.day!), last = Date.parse(daily.at(-1)!.day!);
  const share = (p: ModelPoint) => p.eligible / totals.get(p.day!)!;
  const series = new Map<string, ModelPoint[]>();
  for (const p of daily) {
    const key = keyOf(p);
    if (!series.has(key)) series.set(key, []);
    series.get(key)!.push(p);
  }
  const [highlight, setHighlight] = useState("");
  const [chosen, choose] = useState<number>();
  const span = (last - first) / dayMs;
  const index = Math.min(chosen ?? span, span);
  const day = new Date(first + index * dayMs).toISOString().slice(0, 10);
  const position = span ? 1 + 98 * index / span : 50;
  const chart = (title: string, value: (p: ModelPoint) => number | null, kind: Metric) => {
    const max = kind === "cache" ? 1 : daily.reduce((m,p) => Math.max(m,value(p) ?? 0),0) || 1;
    return <div><h3>{title}</h3>
      <div className="model-line" aria-hidden="true" onPointerDown={e => {
        const rect = e.currentTarget.getBoundingClientRect();
        choose(Math.max(0, Math.round(((e.clientX - rect.left) / rect.width - 0.01) * span / 0.98)));
      }}>
        <i style={{ left: position + "%" }} />
        {[0, .5, 1].map(t => <span key={t} style={{bottom: (6 + t * 148)/160*100 + "%"}}>{format(kind, max*t)}</span>)}
        <svg viewBox="0 0 1000 160" preserveAspectRatio="none">
          {[...series].map(([key, points]) => {
            let previous = -Infinity;
            const path = points.map(p => {
              const y = value(p), t = Date.parse(p.day!);
              if (y == null) return "";
              const x = last === first ? 500 : 10 + 980 * (t - first) / (last - first);
              const command = t - previous === dayMs ? "L" : "M";
              previous = t;
              return `${command}${x},${154 - 148 * y / max}h0.01`;
            }).join("");
            return <path key={key} d={path} fill="none" stroke={color(points[0]!)} strokeOpacity={highlight && highlight !== key ? .13 : 1} strokeWidth={highlight === key ? 3.5 : 2} vectorEffect="non-scaling-stroke" strokeLinecap="round" />;
          })}
        </svg>
      </div>
      <div className="model-ends"><span>{dayLabel(daily[0]!.day!, true)}</span><span>{dayLabel(daily.at(-1)!.day!, true)}</span></div>
    </div>;
  };
  return <>
    <div className="model-trends">{chart(metrics[metric], p => p.value, metric)}{chart("Share of eligible work", share, "cache")}</div>
    <div className="model-controls">
      <label>Read day <input type="range" min="0" max={span} value={index} disabled={!span}
        aria-valuetext={dayLabel(day, true)} onChange={e => choose(e.target.valueAsNumber)} /></label>
      <b aria-live="polite">{dayLabel(day, true)}</b>
    </div>
    <div className="model-key" onPointerLeave={() => setHighlight("")} onBlur={() => setHighlight("")}>
      {[...series].map(([key, points]) => {
        const p = points.find(row => row.day === day);
        return <button key={key} type="button" onFocus={() => setHighlight(key)} onPointerEnter={() => setHighlight(key)} aria-disabled={!p?.n} onClick={() => { if (p?.n) pick(p); }}>
          <i style={{ background: color(points[0]!) }} />{shortName(points[0]!)} · {p ? format(metric, p.value) + " · " + pct(share(p), 1) : "No data"}
        </button>;
      })}
    </div>
    <p className="hint">Tap a chart or move the slider to read both charts. Gaps mean no measurement. Only days with eligible work appear below.</p>
    <div className="model-scroll"><table aria-label="Daily measurements"><thead><tr><th>Day</th><th>Model</th><th>{metrics[metric]}</th>
      <th>Share</th><th>Measured / eligible</th></tr></thead><tbody>{daily.map(p => <tr key={keyOf(p) + p.day}>
        <th scope="row">{dayLabel(p.day!, true)}</th><td><button className="linkish" type="button" disabled={!p.n} onClick={() => pick(p)}>{label(p)}</button></td>
        <td>{format(metric, p.value)}</td><td>{pct(share(p), 1)}</td><td>{sample(p)}</td></tr>)}</tbody></table></div>
  </>;
}
