import { useState } from "react";
import type { ModelPoint } from "../../api";
import { color, distribution, format, keyOf, label, sample } from "./display";
import { metrics, type Metric } from "./search";

export type Pick = (point: ModelPoint) => void;
type Props = { rows: ModelPoint[]; metric: Metric; pick: Pick };

function Scatter({ rows, pick }: Omit<Props, "metric">) {
  const [active, setActive] = useState("");
  const points = rows.filter(p => p.value != null && p.y != null);
  if (!points.length) return <p>No observations with both price and elapsed time. Try a single measure.</p>;
  const maxX = Math.max(...points.map(p => p.value!)) || 1;
  const maxY = Math.max(...points.map(p => p.y!)) || 1;
  const maxN = Math.max(...points.map(p => p.n));
  const read = (p: ModelPoint) => [label(p), format("cost", p.value), format("elapsed", p.y), sample(p)].join(" · ");
  const current = points.find(p => keyOf(p) === active);
  return <div role="group" aria-label="Median cost versus observed time" onKeyDown={e => { if (e.key === "Escape") setActive(""); }}>
    <div className="model-read">{current ? read(current) : "Cost increases to the right, time increases upward. Larger dots represent more observations."}</div>
    <div className="model-plot">
      {[0, 0.25, 0.5, 0.75, 1].map(t => <div key={t} className="model-grid" style={{ bottom: t * 100 + "%" }}>
        <span>{format("elapsed", maxY * t)}</span></div>)}
      {[0, 0.5, 1].map(t => <span className="model-tick" key={t} style={{ left: t * 100 + "%" }}>{format("cost", maxX * t)}</span>)}
      {points.toSorted((a, b) => b.n - a.n).map(p => <button key={keyOf(p)} type="button" className="model-dot" aria-pressed={keyOf(p) === active}
        style={{ left: p.value! / maxX * 100 + "%", bottom: p.y! / maxY * 100 + "%" }}
        aria-label={read(p)} onFocus={() => setActive(keyOf(p))} onPointerEnter={() => setActive(keyOf(p))}
        onClick={() => pick(p)}><span style={{ background: color(p), width: 38 * Math.sqrt(p.n / maxN) }} /></button>)}
    </div>
    <div className="model-key">{points.map(p => <button type="button" key={keyOf(p)} onFocus={() => setActive(keyOf(p))}
      onPointerEnter={() => setActive(keyOf(p))} onClick={() => pick(p)} aria-pressed={keyOf(p) === active}>
      <i style={{ background: color(p) }} />{label(p)}</button>)}</div>
  </div>;
}

function Ranking({ rows, metric, pick }: Props) {
  const max = Math.max(0, ...rows.map(p => p.value ?? 0)) || 1;
  const direction = metric === "speed" || metric === "cache" ? -1 : 1;
  return <div className="model-ranking">{rows.filter(p => p.value != null).sort((a,b) => direction * (a.value! - b.value!)).map(p =>
    <button type="button" key={keyOf(p)} onClick={() => pick(p)}>
      <span>{label(p)}</span><span className="model-track"><i style={{ width: p.value! / max * 100 + "%", background: color(p) }} /></span>
      <b>{format(metric, p.value)}</b></button>)}</div>;
}

export function Compare({ rows, metric, pick }: Props) {
  type Column = "model" | "value" | "y" | "n" | "p90";
  const [sort, setSort] = useState<{ col: Column; dir: number }>({ col: "value", dir: 1 });
  const { col, dir } = sort;
  const sorted = rows.toSorted((a, b) => {
    if (col === "model") return dir * label(a).localeCompare(label(b));
    const x = a[col], y = b[col];
    if (x == null || y == null) return Number(x == null) - Number(y == null);
    return dir * (x - y);
  });
  const th = (key: Column, title: string) => <th scope="col" aria-sort={col !== key ? undefined : dir > 0 ? "ascending" : "descending"}>
    <button type="button" className="linkish" onClick={() => setSort({ col: key, dir: col === key ? -dir : 1 })}>
      {title}{col === key ? dir > 0 ? " ↑" : " ↓" : ""}</button></th>;
  return <>
    {metric === "scatter" ? <Scatter rows={rows} pick={pick} /> : <Ranking rows={rows} metric={metric} pick={pick} />}
    <div className="model-scroll"><table aria-label="Model comparison"><thead><tr>{th("model", "Model")}
      {th("value", metric === "scatter" ? "Median cost" : distribution(metric) ? "Median" : metrics[metric])}
      {metric === "scatter" && th("y", "Median time")}{distribution(metric) && th("p90", "p90")}{th("n", "Measured / eligible")}
    </tr></thead><tbody>{sorted.map(p => <tr key={keyOf(p)}>
      <th scope="row">{p.n ? <button className="linkish" type="button" onClick={() => pick(p)}>{label(p)}</button> : label(p)}</th>
      <td>{format(metric, p.value)}</td>{metric === "scatter" && <td>{format("elapsed", p.y)}</td>}
      {distribution(metric) && <td>{format(metric, p.p90)}</td>}<td>{sample(p)}{!p.n && " · no measurement"}</td>
    </tr>)}</tbody></table></div>
  </>;
}
