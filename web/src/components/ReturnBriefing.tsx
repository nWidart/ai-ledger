import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { when } from "../format";
import { queries } from "../queries";
import { usePageVisible } from "../usePageVisible";
import { compareVisit, useBriefingSetting, type Briefing } from "./briefing";
import { appLink } from "./sheets/session";
import "./ReturnBriefing.css";

/** The nav owns the status request, including the fresh read when a tab becomes visible. Wait out an initial ingest.
 *  After one good answer, unmount the query so Live notices and Refresh cannot replay a comparison. */
function Capture({ finish }: { finish: (result: Briefing | null) => void }) {
  const status = useQuery({ ...queries.status, enabled: false });
  const ready = status.isSuccess && !status.isFetching && !status.data.ingesting && !status.data.error && !!status.data.last_ingest;
  const snapshot = useQuery({ ...queries.briefing, enabled: ready });
  const captured = useRef(false);
  useEffect(() => {
    if (!captured.current && ready && snapshot.isSuccess && snapshot.isFetchedAfterMount && !snapshot.isFetching) {
      captured.current = true;
      finish(compareVisit(snapshot.data, status.data));
    }
  }, [finish, ready, snapshot.data, snapshot.isFetchedAfterMount, snapshot.isFetching, snapshot.isSuccess, status.data]);
  return null;
}

function Visit() {
  const [result, setResult] = useState<Briefing | null | undefined>();
  if (result === undefined) return <Capture finish={setResult} />;
  return result ? <Summary briefing={result} dismiss={() => setResult(null)} /> : null;
}

function Summary({ briefing, dismiss }: { briefing: Briefing; dismiss: () => void }) {
  const ref = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const el = ref.current!, root = document.documentElement.style;
    const measure = () => root.setProperty("--briefing-h", el.getBoundingClientRect().height + "px");
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => { ro.disconnect(); root.removeProperty("--briefing-h"); };
  }, []);
  return <section ref={ref} className="wrap return-briefing" aria-labelledby="briefing-title">
    <div className="panel">
      <header><h2 id="briefing-title">Since your last visit</h2>
        <span>All projects · {when(briefing.since)} – {when(briefing.at)}</span>
        <button type="button" onClick={() => { dismiss(); document.getElementById("lede")?.focus({ preventScroll: true }); }}>Dismiss</button>
      </header>
      <ul>{briefing.items.map(item => <li key={item.page}>
        <a href={item.href} onClick={appLink}><b>{item.page}</b> {item.text}</a>
      </li>)}</ul>
    </div>
  </section>;
}

export function ReturnBriefing() {
  const setting = useBriefingSetting(), visible = usePageVisible();
  return setting === "on" && visible ? <Visit /> : null;
}
