## Context

The usage transaction already prices both windows, groups projects across their union and builds the sessions in each. The displayed project matrix can fold small rows, and recent sessions omit the previous period.

## Goals / Non-Goals

Explain the change in recorded, priced usage locally. Preserve project and session navigation, existing filters, chart accessibility and saved preferences. Do not infer causes, change pricing or predict bills.

## Decisions

- Enrich each existing change with up to three costliest sessions per side and counts of unpriced requests from the already scoped session rows. Include window costs and reuse the existing title lookup without scanning additional prompts. Reusing the transaction avoids a second fetch drifting after ingestion and keeps previous-only and unnamed projects inspectable.
- Rank signed deltas by magnitude within each direction. Compute the net from full-precision period totals. Keep projects with an unknown side out of the rankings and account for their known contributions separately. A window with no requests contributes zero. An entirely unpriced window has no comparison.
- Use an inline disclosure that resets with the data scope. Keep the existing monthly gauge calculation and make the coverage explicit. Choose Total only when no valid breakdown is saved. Use the daily cost directly for the neutral series and avoid duplicating totals in readouts.

## Risks / Trade-offs

- Extra payload size grows with projects. Cap evidence per side and label the limit. The inspector still describes the full session.
- Independent currency rounding can obscure small movements. Show cents, mark sub-cent amounts and explain rounding. Retain the thin-history warning.
- Large lists can push the chart down. Keep the explanation closed until requested.
