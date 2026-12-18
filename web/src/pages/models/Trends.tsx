import { useCallback, useMemo, useState } from "react";
import type { ModelPoint } from "../../api";
import { niceMax, textScale } from "../../components/chart";
import { EChart, type Shown } from "../../components/echart/EChart";
import type { EChartsOption, LineSeriesOption } from "../../components/echart/echarts";
import { axisTitle, baseOption, labelWidth, lineSeries, selectionMark, trackAxes, trackLayout, tracksOption,
  valueAxis, ZOOM_FROM, zoomSlider } from "../../components/echart/option";
import { stackSeries } from "../../components/echart/stack";
import type { ChartEnv } from "../../components/echart/tokens";
import { useZoomReset } from "../../components/echart/zoomReset";
import { big, dayLabel, dayRange, niceStep, num, pct } from "../../format";
import type { Pick } from "./Compare";
import { color, keyOf, label, sample, shortName } from "./display";
import { metrics, type Metric } from "./search";

function timeline(rows: ModelPoint[]) {
  const daily = rows.filter(p => p.day).sort((a,b) => a.day!.localeCompare(b.day!));
  const days = dayRange(daily[0]!.day!, daily.at(-1)!.day!);
  const totals = new Map<string, number>();
  const byModel = new Map<string, Map<string, ModelPoint>>();
  for (const p of daily) {
    const key = keyOf(p);
    if (!byModel.has(key)) byModel.set(key, new Map());
    byModel.get(key)!.set(p.day!, p);
    totals.set(p.day!, (totals.get(p.day!) ?? 0) + p.eligible);
  }
  const share = (p: ModelPoint) => p.eligible / totals.get(p.day!)!;
  const groups = rows.filter(p => !p.day && !p.workload).sort((a,b) => b.eligible - a.eligible).map(p => {
    const key = keyOf(p), points = byModel.get(key)!;
    return { key, point: p, name: shortName(p), ink: color(p), points, data: days.map(day => points.get(day)?.value ?? null) };
  });
  const shares = days.map(day => groups.map(g => {
    const p = g.points.get(day);
    return p ? share(p) : 0;
  }));
  return { days, totals, groups, shares, share };
}

// Keep the table and point reading at higher precision than the scale.
function reading(metric: Metric, n: number | null) {
  if (n == null) return "–";
  const decimal = (digits: number) => n.toLocaleString(undefined, { maximumFractionDigits: digits });
  switch (metric) {
    case "cost": case "commit": return n > 0 && n < .000001 ? "<$0.000001" : "$" + n.toLocaleString(undefined,
      { minimumFractionDigits: 2, maximumFractionDigits: n < .01 ? 6 : 4 });
    case "retry": case "elapsed": return decimal(3) + " s";
    case "cache": return pct(n, 2);
    case "speed": return decimal(2) + " tok/s";
    default: return decimal(2);
  }
}

const layout = (scale: number, slider: boolean) => trackLayout(scale, {
  margin: { t: 32, r: 12, b: 34, l: 62 }, tracks: [{ fixed: 208, scaled: 44 }, { fixed: 82, scaled: 32 }], gap: 48, slider,
});

export function Trends({ rows, metric, pick, solo }: { solo: string; rows: ModelPoint[]; metric: Metric; pick: Pick }) {
  const model = useMemo(() => timeline(rows), [rows]);
  const { days, groups, share, shares, totals } = model;
  const isolated = groups.find(g => g.key === solo);
  const [highlight, setHighlight] = useState("");
  const [pinned, pin] = useState("");
  const [window, setWindow] = useState<Shown | null>(null);
  const { ref, button, onZoom } = useZoomReset();
  const zoom = days.length >= ZOOM_FROM, scale = textScale();
  const from = window?.from ?? 0, to = Math.min(window?.to ?? days.length-1, days.length-1);
  const selected = days.indexOf(pinned);
  const index = selected >= from && selected <= to ? selected : to;
  const option = useCallback((env: ChartEnv): EChartsOption => {
    const box = layout(scale, zoom);
    const focus = isolated ?? groups.find(g => g.key === highlight);
    const visible = isolated ? [isolated] : groups;
    const peak = visible.reduce((max,g) => g.data.reduce<number>((m,v) => Math.max(m,v ?? 0),max),0);
    const axis = metric === "cache" ? { max: 1, step: .25 } : niceMax(peak, raw => niceStep(raw * .65));
    const tick = (v: number) => {
      if (metric === "tokens" && v >= 1000) return big(v);
      const number = v.toLocaleString(undefined, { maximumFractionDigits: 8 });
      if (metric === "elapsed" || metric === "retry") return number + "s";
      if (metric === "speed") return number;
      if (metric === "cost" || metric === "commit") return "$" + number;
      return metric === "cache" ? pct(v) : number;
    };
    const widest = Math.max(...Array.from({ length: Math.round(axis.max / axis.step)+1 }, (_,i) => labelWidth(env,tick(i*axis.step))));
    box.left = Math.max(box.left, widest + 10 * scale);
    const title = (s: string) => axisTitle(env,s,Math.max(0,env.width-box.left-box.right));
    const tracks = tracksOption(env, { layout: box, labels: days, format: d => dayLabel(d), y: [
      { ...valueAxis(env,{ ...axis, format: tick }), ...title(metric === "speed" ? "Output tokens / s" : metrics[metric]) },
      { ...valueAxis(env,{ max: 1, step: .5, format: v => pct(v) }), ...title("Share of eligible work") },
    ] });
    const lines = visible.map(({key, ink, data}, i): LineSeriesOption => {
      const active = key === focus?.key, opacity = focus && !active ? .15 : 1;
      const base = lineSeries(env, { id: key, data, color: ink, ...trackAxes(0) });
      return { ...base, z: active ? 6 : 3, symbol: "circle", symbolSize: active ? 7 : days.length > 90 ? 2 : 5, showAllSymbol: true,
        areaStyle: isolated ? { color: env.color(ink), opacity: .08 } : undefined,
        lineStyle: { ...base.lineStyle, width: active ? 2.8 : 1.8, opacity, type: env.forced && i%2 ? "dashed" : "solid" },
        itemStyle: { ...base.itemStyle, borderColor: env.ink.surface, borderWidth: 1, opacity } };
    });
    const bars = stackSeries({ env, ...trackAxes(1), hatched: () => false, values: shares, proportional: true,
      kinds: groups.map(g => ({ k: g.key, c: g.ink, o: focus && g !== focus ? .18 : 1 })) });
    return { ...baseOption(env), ...tracks, animation: false,
      series: [...lines, bars, ...(pinned && selected === index ? [selectionMark(env,{ index })] : [])],
      ...(zoom ? { dataZoom: [{ ...zoomSlider(env), left: box.left, right: box.right }] } : {}) };
  }, [days, groups, shares, isolated, highlight, metric, scale, zoom, pinned, selected, index]);
  const read = (i: number) => [dayLabel(days[i]!,true), ...groups.map(g => {
    const p = g.points.get(days[i]!);
    return g.name + " " + (p ? reading(metric,p.value) + ", " + pct(share(p),2) : "no data");
  })].join(". ");
  const dailyPanel = (at: number | null) => {
    const day = days[at ?? index]!;
    return <aside className="trend-day" aria-label="Daily values" onPointerLeave={() => setHighlight("")} onBlur={() => setHighlight("")}>
      <div className="trend-date"><strong>{dayLabel(day,true)}</strong><small>{num(totals.get(day) ?? 0)} eligible</small></div>
      <div className="trend-cols"><span>Model</span><span>{metric === "cost" || metric === "commit" ? "Cost" : "Value"}</span><span>Share</span></div>
      {groups.map(g => {
        const p = g.points.get(day);
        return <button key={g.key} type="button" className="trend-cols" aria-disabled={!p?.n}
          onFocus={() => setHighlight(g.key)} onPointerEnter={() => setHighlight(g.key)} onClick={() => { if (p?.n) pick(p); }}>
          <span><i style={{ background: g.ink }} />{g.name}</span>
          <b>{p ? reading(metric,p.value) : "–"}</b><span>{p ? pct(share(p),2) : "–"}</span>
          <small>{p ? num(p.n) + " / " + num(p.eligible) + " measured" + (p.n > 0 && p.n < 5 ? " · small sample" : "") : "No data"}</small>
        </button>;
      })}
      <label className="trend-scrub">Read day <input type="range" min={from} max={to} value={index} disabled={to === from}
        aria-valuetext={dayLabel(days[index]!,true)} onChange={e => pin(days[e.target.valueAsNumber]!)} /></label>
    </aside>;
  };
  return <>
    <div className="trend-help">
      <span>Click a day or press Enter to keep it.{zoom && " Use + and − to zoom."}</span>{button("Show all days")}
    </div>
    <div className="model-trends">
      <EChart label="Model trends and daily share. Use the arrow keys to read a day." ref={ref}
        height={layout(scale,zoom).height} option={option} view={metric} pointKeys={days} points={days.length} read={read}
        readout={dailyPanel} zoom={zoom} onZoom={shown => { setWindow(shown); onZoom(shown); }}
        readZoom={s => s ? dayLabel(days[s.from]!) + " to " + dayLabel(days[s.to]!) : "All days"}
        onActivate={i => pin(days[i]!)} />
    </div>
    <p className="hint">Gaps mean no measurement. A count of 0 / 0 means no eligible work.</p>
    <div className="model-scroll"><table aria-label="Daily measurements"><thead><tr><th>Day</th><th>Model</th><th>{metrics[metric]}</th>
      <th>Share</th><th>Measured / eligible</th></tr></thead><tbody>{days.map(day => groups.map(g => {
        const p = g.points.get(day);
        if (!p) return <tr key={g.key + day}><th scope="row">{dayLabel(day, true)}</th><td>{label(g.point)}</td>
          <td>No data</td><td>{totals.has(day) ? pct(0, 2) : "–"}</td><td>0 / 0</td></tr>;
        return <tr key={g.key + day}>
        <th scope="row">{dayLabel(p.day!, true)}</th><td><button className="linkish" type="button" disabled={!p.n} onClick={() => pick(p)}>{label(p)}</button></td>
        <td>{reading(metric, p.value)}</td><td>{pct(share(p), 2)}</td><td>{sample(p)}</td></tr>;
      }))}</tbody></table></div>
  </>;
}
