import type { Previous, UsagePayload } from "../../api";
import { Movements } from "../../components/Movements";
import { appLink, projectHref } from "../../components/sheets/session";
import { dayLabel } from "../../format";

export function CommitChanges({ d, previous }: { d: UsagePayload; previous: Previous }) {
  const projects = new Map<string | null, { before: number; now: number }>();
  for (const r of previous.commit_projects) projects.set(r.project, { before: r.commits, now: 0 });
  for (const r of d.work_projects) {
    if (!r.commits) continue;
    const counts = projects.get(r.project) ?? { before: 0, now: 0 };
    counts.now += r.commits;
    projects.set(r.project, counts);
  }
  const entries = Array.from(projects, ([id, { before, now }]) => ({
    id, before, now, delta: now - before,
    label: id && now ? <a href={projectHref(id, d.range, d.source, d.automated)} onClick={appLink}>{id}</a> : id || "No project",
  }));
  const before = previous.commits, now = d.totals.commits;
  const span = (start: string, end: string) => dayLabel(start, true) + " – " + dayLabel(end, true);
  return <Movements caption="Commits by project" detail={span(previous.start, previous.end) + " vs " + span(d.start!, d.end)}
    entries={entries} total={{ id: null, label: "Total", before, now, delta: now - before }} />;
}
