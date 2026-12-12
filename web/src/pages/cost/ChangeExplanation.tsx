import type { Change, CostEvidence, UsagePayload, View } from "../../api";
import { sessionLink, sessionSheetHref, shortId } from "../../components/sheets/session";
import { plural } from "../../format";
import { amount, periodCost } from "./cost";

const name = (row: Change) => row.project || "(no project)";

function Evidence({ label, cost, data, view }: { label: string; cost: number | null; data: CostEvidence | null; view: View }) {
  const search = { project: view.project, range: String(view.range), source: view.source, auto: view.automated };
  return <div>
    <b>{label} · {data ? amount(cost) : "No requests"}</b>
    {!!data?.unpriced && <div>{plural(data.unpriced, "unpriced request")}</div>}
    {data?.sessions.map(s => <a key={s.session_id} href={sessionSheetHref("/cost", search, s.session_id)} {...sessionLink(s.session_id)}>
      <span>{s.title || shortId(s.session_id)}</span>
      <span>{amount(s.cost)}</span>
    </a>)}
  </div>;
}

/** The API orders the union by absolute movement, with a name tie-break. Partition without folding any projects. */
export function ChangeExplanation({ d }: { d: UsagePayload }) {
  const { changes } = d;
  if (!d.previous || !changes) return null;
  const before = periodCost(d.previous), now = periodCost(d.totals);
  const net = before == null || now == null ? null : now - before;
  const up = changes.filter(r => r.delta != null && r.delta > 0);
  const down = changes.filter(r => r.delta != null && r.delta < 0);
  const unknown = changes.filter(r => r.delta == null);
  const flat = changes.filter(r => r.delta === 0);
  const max = Math.max(up[0]?.delta ?? 0, -(down[0]?.delta ?? 0));
  const excluded = (side: "current" | "prior") => changes.reduce((sum, r) => sum + (r[side]?.unpriced ?? 0), 0);
  const last = excluded("prior"), thisPeriod = excluded("current");
  const sum = (rows: Change[]) => rows.reduce((total, r) => total + r.delta!, 0);
  const leaders = (rows: Change[], direction: string) => {
    const pair = rows.slice(0, 2);
    return pair.length > 0 && <>Estimated cost {direction} by <b>{amount(Math.abs(sum(pair)))}</b> {pair.length === 1 ? "in" : "across"} <b>{pair.map(name).join(" and ")}</b>. </>;
  };
  // A project with one wholly unpriced window has no delta, but its priced side still contributes to the headline.
  const known = unknown.reduce((total, r) => total + (r.cost ?? 0) - (r.prev_cost ?? 0), 0);
  const group = (title: string, rows: Change[], subtotal?: number) => rows.length > 0 && <div className="movement-group">
    <h3>{title}{subtotal != null && <span>{amount(subtotal, true)}</span>}</h3>
    {rows.map(r => {
      const delta = net == null ? null : r.delta;
      return <details key={JSON.stringify(r.project)}>
        <summary>
          <span>{name(r)} {r.new ? <small>New</small> : !r.current && <small>Previous only</small>}</span>
          <span className="movement-bar" aria-hidden="true">{!!delta && <i style={{
            width: Math.abs(delta) / max * 50 + "%", [delta > 0 ? "left" : "right"]: "50%",
          }} />}</span>
          <strong>{amount(delta, true)}</strong>
        </summary>
        <div className="evidence">
          <Evidence label="Previous" cost={r.prev_cost} data={r.prior} view={d} />
          <Evidence label="Current" cost={r.cost} data={r.current} view={d} />
        </div>
      </details>;
    })}
  </div>;
  return <section className="panel changes" aria-labelledby="change-title">
    <h2 id="change-title">What changed? <span>{amount(before)} → {amount(now)}{net != null && <> · Net {amount(net, true)}</>}</span></h2>
    <p>{net == null ? "One or both periods have no priced requests, so the change is unknown." : <>
      {leaders(up, "rose")}{leaders(down, "fell")}
      {!max && !unknown.length && "Estimated cost stayed the same in every project."}
    </>}</p>
    {!!(last || thisPeriod) && <p>Unpriced requests excluded · {last} previous · {thisPeriod} current.
      {net != null && !!unknown.length && <> Projects with unknown changes contribute {amount(known, true)} to the net from their priced amounts alone.</>}</p>}
    <div className="hint">Expand a project to see its top three sessions by cost in each period. Amounts are rounded after calculation.</div>
    {net == null ? group("Projects", changes) : <>
      {group("Increases", up, sum(up))}
      {group("Decreases", down, sum(down))}
      {group("Unknown change", unknown)}
      {group("Unchanged", flat)}
    </>}
  </section>;
}
