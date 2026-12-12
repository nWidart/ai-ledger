## Context

The store already records a session window separately from the price table. Context consults both, while Activity and Judgments look up only the peak model. A tool result also carries a nullable pass flag independently of its end time. The seeded demo includes a failed test with a start and a result but no end.

## Goals / Non-Goals

- A session has one peak share across historical views. Identical filters yield the same near-limit count and matches.
- Passed plus failed equals the run count in every comparison. Unknown results contribute to neither outcome.
- Keep existing view membership, list caps, response shapes and call timing semantics. No new UI, parser changes, estimated timestamps or store rebuild.

## Decisions

1. Resolve the window once in shared SQL over sessions and the existing price relation. Prefer a positive recorded size, then a positive size for the peak model. Otherwise leave it null. A left join keeps unpriced sessions. Use the whole-session peak even for a shorter selection. Treat the store's initial zero peak as unmeasured. The threshold is inclusive at 80% before rounding. Duplicating the lookup in Python and SQL risks drifting again.
2. Count non-null test and build outcomes. Each boolean result contributes once to the total and once to either passed or failed. The same calculation serves Activity and shell tool details. The failed list, session rows and Prometheus already use boolean outcomes. Requiring an end timestamp would lose real failures and counting every attempt would treat pending calls as failures in the rate.
3. Preserve call counts by start time with end time as fallback. Calls without results still count as attempts. Only positive durations contribute to latency. Errors and recovery use end timestamps, so an undated failure can appear in Activity without a corresponding dated error. Keep these separate scopes explicit in the docs.

## Risks / Trade-offs

- Changing a window can move a session across the threshold in either direction. Cover stated and missing sizes, a conflicting fallback, the exact boundary, filtering and unknown windows.
- Test totals can rise or fall for old data. Check outcomes missing timestamps and timestamps missing outcomes, including a view with no known outcomes.
- Verify with a synthetic store and generated web fixtures. Deployment needs no migration. Reverting the read queries restores the previous behavior.
