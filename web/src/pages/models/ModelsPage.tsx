import { useEffect, useRef, useState } from "react";
import { viewOf, type ModelPoint, type View } from "../../api";
import { HowMeasured } from "../../components/HowMeasured";
import { useScopeProjects } from "../../components/ScopeBar";
import { openSessionSheet, sessName } from "../../components/sheets/session";
import { queries } from "../../queries";
import { setSearch, useSearchOf, useView } from "../../url";
import { useApi } from "../../useApi";
import { Compare } from "./Compare";
import { absentLabel, Pair } from "./Breakdowns";
import { Trends } from "./Trends";
import { distribution, keyOf, label, shortName } from "./display";
import { metrics, modelSearch, optionsOf } from "./search";
import "./models.css";

function Evidence({ point, view, options, close }: {
  point: ModelPoint; view: View; options: Record<string, string>; close: () => void;
}) {
  const [offset, setOffset] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus(); }, [offset]);
  const { data, error, retry } = useApi(queries.evidence(view, { ...options, model: point.model, effort: point.effort,
    workload: point.workload ?? options.workload ?? "", day: point.day ?? "", offset: String(offset) }));
  return <section className="panel model-evidence">
    <div className="model-controls"><h2 tabIndex={-1} ref={heading}>
      Sessions · {label(point)} {point.day} {point.workload}</h2><button type="button" onClick={close}>Close list</button></div>
    {error ? <button type="button" onClick={retry}>Retry session list</button> : !data ? "Loading sessions…" :
      <>{!data.sessions.length && <p>No contributing sessions remain.</p>}
        {data.sessions.map(s => <div key={s.session_id}><button className="linkish" type="button" data-session={s.session_id} title={s.title || s.session_id}
          onClick={() => openSessionSheet(s.session_id)}>{sessName(s)}</button> · {s.samples} {options.unit}{s.samples === 1 ? "" : "s"}</div>)}
        {offset > 0 && <button type="button" onClick={() => setOffset(offset - 20)}>Previous</button>}
        {data.more && <button type="button" onClick={() => setOffset(offset + 20)}>Next</button>}</>}
  </section>;
}

export function ModelsPage() {
  const [h] = useView();
  const view = viewOf(h), s = useSearchOf(modelSearch), options = optionsOf(s);
  const { tab, metric, split, unit, workload } = s;
  const { data, loading, error, retry } = useApi(queries.models(view, options));
  useScopeProjects(data?.projects ?? []);
  const groups = data?.rows.filter(p => !p.day && !p.workload) ?? [];
  const missingPlot = s.plot && !groups.some(p => keyOf(p) === s.plot);
  const [detail, setDetail] = useState<{ point: ModelPoint; scope: string; opener: Element | null }>();
  const scope = JSON.stringify([view, s]);
  const pick = (point: ModelPoint) => setDetail({ point, scope, opener: document.activeElement });
  const pair = !s.left && !s.right && groups.length >= 2 ? { left: keyOf(groups[0]!), right: keyOf(groups[1]!) } : {};
  const tabs = { compare: "Compare", pair: "Head to head", trends: "Trends" };
  return <main className="wrap pg-models" id="content" aria-busy={loading}>
    <div className="model-controls">
      <h1 className="lede" id="lede" tabIndex={-1}>Models</h1>
      <div className="seg" role="group" aria-label="Models view">{Object.entries(tabs).map(([id, title]) =>
        <button type="button" aria-pressed={tab === id} key={id} onClick={() => setSearch({ tab: id, ...(id === "pair" ? pair : {}) }, { push: true })}>{title}</button>)}</div>
    </div>
    <p className="sub">Each task starts with one user prompt. Compare similar work for a fairer ranking.
      <HowMeasured what="model comparisons" docs="pages/models">The first prompt sets the local day. Observed time runs through the last recorded request or tool result.
        Sessions sum their tasks. Estimates use reported costs or API prices and exclude partially priced work. They do not measure subscription charges.
        Speed uses only single-model sessions with recorded model time. A small sample has fewer than five observations.</HowMeasured></p>
    <section className="panel">
      <div className="model-controls">
        <label>Measure <select value={metric} onChange={e => setSearch({ metric: e.target.value })}>
          {Object.entries(metrics).map(([id, name]) => id !== "scatter" || tab === "compare" ? <option value={id} key={id}>{name}</option> : null)}
        </select></label>
        <label>Group by <select disabled={metric === "speed"} value={unit} onChange={e => setSearch({ unit: e.target.value })}>
          <option value="task">Task</option><option value="session">Session</option></select></label>
        <label><input type="checkbox" checked={split === "1"} onChange={e => setSearch({ split: e.target.checked, left: null, right: null, plot: null })} /> Split by effort</label>
        {(data?.workloads.length || workload) ? <label>Workload <select value={workload} onChange={e => setSearch({ workload: e.target.value })}>
          <option value="">All workloads</option>{[...new Set([...(data?.workloads ?? []), workload])].map(w => w && <option key={w}>{w}</option>)}
        </select></label> : null}
      </div>
      <h2>{metric === "scatter" ? "Cost vs. time" : distribution(metric) ? "Median " + metrics[metric].toLowerCase() : metrics[metric]}
        {distribution(metric) || metric === "scatter" ? " per " + unit : ""}</h2>
      {metric === "speed" && <p className="hint">Output tokens per second of recorded model time. Only single-model sessions with timing qualify.</p>}
      {tab === "trends" && data && (groups.length > 0 || s.plot) && <div className="trend-help">
        <label>Plot <select value={s.plot} onChange={e => setSearch({ plot: e.target.value })}>
          <option value="">All models</option>
          {missingPlot && <option value={s.plot}>{absentLabel(s.plot)} · no data</option>}
          {groups.toSorted((a,b) => b.eligible - a.eligible).map(p => <option key={keyOf(p)} value={keyOf(p)}>{shortName(p)}</option>)}
        </select></label>
      </div>}
      {error ? <p role="alert">Couldn’t load model comparisons. <button type="button" onClick={retry}>Retry</button></p> :
        !data ? <p>Loading models…</p> : !groups.length && tab !== "pair" ? <p>No eligible {unit}s. Try a wider date range or another source.</p> :
          tab === "pair" ? <Pair rows={data.rows} groups={groups} selection={s} pick={pick} /> :
            tab === "trends" && missingPlot ? <p>No data for this model. Change the filters or choose another model.</p> :
            tab === "trends" ? <Trends key={scope} solo={s.plot} rows={data.rows} metric={metric} pick={pick} /> :
              <Compare key={metric} rows={groups} metric={metric} pick={pick} />}
    </section>
    {detail?.scope === scope && <Evidence key={keyOf(detail.point) + detail.point.day + detail.point.workload}
      point={detail.point} options={options} view={view} close={() => {
        if (detail.opener instanceof HTMLElement) detail.opener.focus();
        setDetail(undefined);
      }} />}
    {data && <p className="hint">Excluded {unit}s by reason · {["mixed", "unknown", "unanswered", "tied"].map(k =>
      (data.coverage[k] ?? 0) + " " + k).join(" · ")}. Unlinked requests or calls · {data.coverage.unlinked ?? 0}.</p>}
  </main>;
}
