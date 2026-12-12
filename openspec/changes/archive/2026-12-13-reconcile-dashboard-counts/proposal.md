## Why

With the same 30-day Codex filter, the demo showed 28 sessions near the limit in Context and none in Activity. Activity also showed 716 passed and 294 failed out of 1,009 runs. Neither discrepancy can be explained by changing the filters.

## What Changes

- Use the window recorded by the session, then the peak model's window, across Context, Activity, the matching Sessions list, Judgments and the session sheet.
- Count a test or build run toward the pass rate exactly when its outcome is known, even if its end time is missing. Apply the same rule to the previous period and the shell tool sheet.
- Explain why the number of calls can exceed the number of outcomes, and why some failures have no dated entry in Errors.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `usage-dashboard` shares the near-limit rule and counts known test outcomes.
- `context-dashboard` drops the exception for Activity and ignores unusable windows.
- `insights-dashboard` uses the session window for the measured peak on a Judgments card.
- `tool-inspector` counts test outcomes the same way as Activity.

## Impact

Read-time queries in metrics, context and insights, backend regression tests, generated fixtures if affected, README, site and changelog. No change to ingestion, storage, API fields, general call counts, the Errors timeline or Live.
