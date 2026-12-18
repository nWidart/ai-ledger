## Context

The store separates user prompts, provider requests and tool calls. Their common keys are session and time. A provider request can be one of many calls serving a prompt. Session runs contain model time only at session granularity. Existing Cost totals include work that may have no identifiable user prompt.

## Goals / Non-Goals

Make cost per user request and latency comparable, explain exclusions and preserve a route back to evidence. Keep the existing dashboards' accounting intact. Do not equate commits, lack of errors or short duration with quality. A later benchmark integration would need separate provenance, version matching and a privacy decision.

## Decisions

### Build one observation set

Use a dedicated Models query module behind `/api/models`. Apply shared session scope first. Derive half-open prompt intervals with lead over each session before applying the local date filter. Attribute main calls by request timestamp and tools by start. Aggregate each stream separately before joining to avoid multiplying cost by tool count. Keep promptless activity and ambiguous boundaries in coverage. Use the same relation for a paginated evidence lookup, passing the selected metric, group and day. Return aggregates and identifiers, never raw transcript lines or workload prefixes.

Use a single known main model as the owner. Preserve distinct recorded model IDs. Group by effort only on request. For helpers, follow a unique recorded spawn and lane chain back to its initiating prompt, including work continuing past the next prompt. Exclude ambiguous helper records and disclose them. Do not infer ownership of detached sessions from project or overlapping time. Attribute helper costs to the initiating model and label the comparison accordingly. Splitting a task across models would duplicate its denominator.

### Keep the denominator visible

Use prompt start for task cohorts and the first prompt for session cohorts. Build sessions from all their prompt intervals before date filtering. This prevents a midnight split from turning one request into two. Explain why totals can differ from Cost. Use DuckDB continuous quantiles for distributions. Calculate ratios from pooled numerators and denominators. Reuse the Cost price calculation including reported costs and the Errors definition of retry time. Keep speed on whole single-model sessions using Activity's run sums. Dividing by elapsed task time would count tool waits as generation.

Use the existing local workload rules for the session's first prompt. Resolve labels locally once per session, including an unmatched bucket. A missing configuration leaves the full population available. Avoid reading full transcripts on every chart switch.

### Make comparisons reproducible

Use the shared page registry, query state, scope bar, cached requests and sheets. Keep Models options page-local. Return summaries and daily aggregates for the selected scope, fetch evidence only on demand. Use the existing scatter and trend interactions and a table alternative. Keep explicit gaps in daily series. Never silently replace a chosen model after a filter change.

## Risks / Trade-offs

- A prompt may be a follow-up or span several goals. Show the definition beside the unit selector. Mark elapsed time as observed through the last recorded event, which may precede completion or include waits.
- Long-running sessions and missing helper links can bias results. Surface exclusions and test boundary cases across providers before release.
- Large joins and workload matching could slow navigation. Profile synthetic long sessions and many short ones, inspect query plans and bound evidence pages. Keep these queries off other dashboards.

## Migration Plan

Ship the API, route, docs and navigation together. Existing stores are read as-is. Rollback removes the route and queries without changing stored data.
