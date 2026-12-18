import { useState, useLayoutEffect, useRef } from "react";
import { big, niceStep } from "../../format";
import { RangeDots, useChartControls, type Controls } from "./ChartControls";
import type { ModelPoint } from "../../api";
import { color, distribution, format, keyOf, label, sample, shortName } from "./display";
import { metrics, type Metric } from "./search";

export type Pick = (point: ModelPoint) => void;
type Props = { rows: ModelPoint[]; metric: Metric; pick: Pick };

function Scatter({ rows, controls }: { rows: ModelPoint[]; controls: Controls }) {
  const [active, setActive] = useState("");
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0, rem: 16 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setSize({ width: el.clientWidth, height: el.clientHeight,
      rem: parseFloat(getComputedStyle(document.documentElement).fontSize) || 16 });
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    measure();
    return () => observer.disconnect();
  }, [rows]);
  const points = controls.visible.toSorted((a,b) => b.n - a.n);
  const { width, height, rem } = size;
  const maxX = ceiling(Math.max(0, ...points.map(p => p.value!)) * 1.07);
  const longest = Math.max(0, ...points.map(p => p.y!));
  const step = longest >= 180 ? Math.ceil(longest / 480) * 60 : Math.max(.001, ceiling(longest * 1.1 / 6));
  const intervals = Math.max(4, Math.ceil(longest * 1.08 / step));
  const maxN = points[0]?.n ?? 1;
  const coords = points.map(p => ({ p, x: width * p.value! / maxX, y: height * (1 - p.y! / (step * intervals)),
    radius: 14 * Math.sqrt(p.n / maxN) }));
  const frontier = coords.filter(a => !coords.some(b => b.x <= a.x && b.y >= a.y && (b.x < a.x || b.y > a.y)))
    .sort((a,b) => a.x - b.x);
  const boxes = coords.map(({ x, y, radius: r }) => ({ x: x-r-4, y: y-r-4, w: r*2+8, h: r*2+8 }));
  // Try positions around each mark in expanding rings. Leave crowded labels to the keyed list.
  const placed = new Map(coords.toSorted((a,b) => a.y-b.y).map(({ p,x,y,radius }) => {
    const w = Math.max(7.6, shortName(p).length * .5 + .8) * rem, h = 2.45 * rem;
    for (let distance = radius + 11; distance < 10 * rem; distance += rem) {
      for (const [dx,dy] of [[1,0],[-1,0],[0,-1],[0,1],[1,-1],[-1,1],[1,1],[-1,-1]] as const) {
        const left = x + dx * distance - (1-dx)*w/2;
        const top = dy === 0 ? Math.max(0, Math.min(height-h, y-h/2)) : y + dy * distance - (1-dy)*h/2;
        if (left < 0 || top < 0 || left+w > width || top+h > height) continue;
        // Don't route a leader through another mark or its caption.
        const endX = left+(1-dx)*w/2, endY = top+(1-dy)*h/2;
        if (boxes.some(b => {
          if (x >= b.x && x <= b.x+b.w && y >= b.y && y <= b.y+b.h) return false;
          const nearX = Math.min(x,endX), nearY = Math.min(y,endY);
          return nearX < b.x+b.w && Math.max(x,endX) > b.x && nearY < b.y+b.h && Math.max(y,endY) > b.y;
        })) continue;
        if (boxes.some(b => left < b.x+b.w && left+w > b.x && top < b.y+b.h && top+h > b.y)) continue;
        boxes.push({ x: left, y: top, w, h },
          { x: Math.min(x,endX), y: Math.min(y,endY), w: Math.abs(x-endX), h: Math.abs(y-endY) });
        return [p, { left, top, w, h, dx, dy }] as const;
      }
    }
    return [p, null] as const;
  }));
  const read = (p: ModelPoint) => [label(p), format("cost", p.value), format("elapsed", p.y), sample(p)].join(" · ");
  const current = points.find(p => keyOf(p) === active);
  const ticks = width > 36 * rem ? 5 : 2;
  const select = (p: ModelPoint, legend = false) => ({
    ...controls.actions(p, legend),
    onFocus: () => setActive(keyOf(p)), onPointerEnter: () => setActive(keyOf(p)),
    "data-dim": !!current && active !== keyOf(p),
  });
  return <div className="model-scatter" role="group" aria-label="Median cost versus observed time"
    onPointerLeave={() => setActive("")} onBlur={() => setActive("")} onKeyDown={e => { if (e.key === "Escape") setActive(""); }}>
    <div className="model-map"><div className="model-captions"><b>Observed time</b><span>↙ Lower cost & shorter time</span></div>
    <div className="model-plot" ref={ref}>
      {!points.length && <span className="model-empty">All models hidden. Choose Show all to restore them.</span>}
      {Array.from({length: intervals+1}, (_, i) => <div key={i} className="model-grid" style={{ bottom: i/intervals * 100 + "%" }}>
        <span>{format("elapsed", step*i)}</span></div>)}
      {Array.from({length: ticks+1}, (_, i) => <div className="model-tick" key={i} style={{ left: i/ticks*100 + "%" }}>
        <span>{format("cost", maxX*i/ticks)}</span></div>)}
      <svg aria-hidden="true" className="model-guides">
        <polyline points={frontier.map(({x,y}) => x+","+y).join(" ")} fill="none" stroke="var(--text-muted)" strokeDasharray="5 5" />
        {coords.map(({p,x,y}) => {
          const box = placed.get(p);
          return box && <line key={keyOf(p)} x1={x} y1={y} x2={box.left+(1-box.dx)*box.w/2} y2={box.top+(1-box.dy)*box.h/2}
            stroke={color(p)} strokeOpacity=".7" />;
        })}
      </svg>
      {coords.map(({p,x,y,radius}) => {
        const box = placed.get(p);
        return <button key={keyOf(p)} type="button" className="model-dot" style={{ left: x, top: y, color: color(p) }}
          aria-label={read(p)} {...select(p)}>
          <i style={{ width: radius*2 }} />
          {box && <span className="model-tag" style={{ left: box.left-x+20, top: box.top-y+20, width: box.w, height: box.h,
            textAlign: box.dx < 0 ? "right" : box.dx > 0 ? "left" : "center" }}>
            <strong>{shortName(p)}</strong>{format("cost",p.value)} · {format("elapsed",p.y)}
          </span>}
        </button>;
      })}
    </div>
    <div className="model-axis">Estimated cost · USD</div>
    <div className="model-read">{current ? read(current) : "Larger dots mean more samples." + (frontier.length > 1 ? " The dashed line shows where faster results cost more." : "")}</div>
    </div>
    <div className="model-order">
      <div className="model-captions"><b>Models</b><span>Median cost</span></div>
      <small>Click to hide or restore</small>
      {rows.toSorted((a,b) => a.value! - b.value!).map(p => <div className="model-choice" key={keyOf(p)}>
        <button type="button" aria-pressed={controls.shown(p)} {...select(p,true)}>
        <i style={{ background: color(p) }} /><strong>{shortName(p)}</strong><b>{format("cost",p.value)}</b>
        <small>{p.n.toLocaleString()} {p.n === 1 ? "sample" : "samples"} · {format("elapsed",p.y)}</small>
      </button>{controls.more(p)}</div>)}
    </div>
  </div>;
}

function ceiling(value: number) {
  if (!value) return 1;
  const base = 10 ** Math.floor(Math.log10(value));
  return Math.ceil(value / base * 2) * base / 2;
}

function Ranking({ rows, metric, controls }: { rows: ModelPoint[]; metric: Metric; controls: Controls }) {
  const direction = metric === "speed" || metric === "cache" ? -1 : 1;
  const ranked = rows.toSorted((a,b) => direction * (a.value! - b.value!));
  const peak = Math.max(0, ...controls.visible.map(p => p.p90 ?? p.value!));
  const step = niceStep(peak / 4);
  const max = metric === "cache" ? 1 : !peak ? 1 : peak <= 3 * step ? 3 * step : 4 * step;
  const tick = (v: number) => metric === "tokens" ? big(v) : format(metric, v);
  const tails = distribution(metric);
  return <div className="model-ranking">
    <div className="model-captions"><b>{direction < 0 ? "Higher is better" : "Lowest first"}</b>
      <span>{tails ? "● Median   ───   ○ p90" : "Pooled across eligible work"}</span></div>
    <div className="model-scale" aria-hidden="true"><div>{[0,.25,.5,.75,1].map(t =>
      <span key={t} style={{ left: t*100+"%" }}>{tick(max*t)}</span>)}</div></div>
    {ranked.map(p => <div key={keyOf(p)} className="model-choice">
      <button type="button" {...controls.actions(p)} aria-label={controls.shown(p) ? readRank(p,metric) : "Show " + label(p)}
        data-hidden={!controls.shown(p)}>
        <strong>{shortName(p)}<small>{sample(p)}</small></strong>
        {controls.shown(p) ? <><RangeDots point={p} max={max} />
          <span><b>{format(metric,p.value)}</b>{tails && <small>p90 {format(metric,p.p90)}</small>}</span></>
          : <span>Hidden · restore</span>}
      </button>{controls.more(p)}
    </div>)}</div>;
}

function readRank(p: ModelPoint, metric: Metric) {
  return [label(p), format(metric,p.value), ...(p.p90 == null ? [] : ["p90 " + format(metric,p.p90)]), sample(p)].join(" · ");
}

export function Compare({ rows, metric, pick }: Props) {
  const points = rows.filter(p => p.value != null && (metric !== "scatter" || p.y != null));
  const controls = useChartControls(points, pick);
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
    {!points.length ? <p>No measurements. Try another measure or a wider range.</p> : <>
      {controls.toolbar}
      {metric === "scatter" ? <Scatter rows={points} controls={controls} /> : <Ranking rows={points} metric={metric} controls={controls} />}
    </>}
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
