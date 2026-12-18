export const metrics = {
  scatter: "Cost vs time", cost: "Estimated cost", elapsed: "Observed time", tokens: "Tokens", commit: "Cost per commit",
  speed: "Output speed", cache: "Cache hit rate", errors: "Failed calls", interruptions: "Interruptions", retry: "Retry time",
};
export type Metric = keyof typeof metrics;

export function modelSearch(raw: Readonly<Record<string, unknown>>) {
  const tab = raw.tab === "pair" || raw.tab === "trends" ? raw.tab : "compare";
  const choice = typeof raw.metric === "string" && Object.hasOwn(metrics, raw.metric) ? raw.metric as Metric : "scatter";
  const metric = tab !== "compare" && choice === "scatter" ? "cost" : choice;
  const str = (key: string) => typeof raw[key] === "string" ? raw[key] : "";
  return { tab, metric, unit: metric === "speed" || raw.unit === "session" ? "session" : "task",
    split: raw.split === "1" ? "1" : "0", workload: str("workload"), left: str("left"), right: str("right"), plot: str("plot") };
}
export type Selection = ReturnType<typeof modelSearch>;
export const optionsOf = ({ metric, unit, split, workload }: Selection) => ({ metric, unit, split, workload });
