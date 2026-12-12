import type { ReactNode } from "react";
import { num } from "../format";
import "./movements.css";

interface Movement { id: string | null; label: ReactNode; before: number; now: number; delta: number }

/** Counts in the middle columns. For errors the last column uses each period's call volume. */
export function Movements({ caption, detail, entries, total, points = false }: {
  caption: string; detail: string; entries: Movement[]; total: Movement; points?: boolean;
}) {
  const row = ({ id, label, before, now, delta }: Movement) => {
    const magnitude = points && Math.abs(delta) < .005 && delta !== 0 ? "<" + num(.01, 2) : num(Math.abs(delta), points ? 2 : 0);
    return <tr key={JSON.stringify(id)}><th scope="row">{label}</th><td>{num(before)}</td><td>{num(now)}</td>
      <td>{delta > 0 ? "+" : delta < 0 ? "−" : ""}{magnitude}</td></tr>;
  };
  return <div className="movements">
    <table>
      <caption>{caption}<span>{detail}</span></caption>
      <thead><tr><th scope="col">{points ? "Error type" : "Project"}</th><th scope="col">Before</th>
        <th scope="col">After</th><th scope="col">{points ? "Points" : "Change"}</th></tr></thead>
      <tbody>{[...entries].sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta)).map(row)}</tbody>
      <tfoot>{row(total)}</tfoot>
    </table>
  </div>;
}
