## Context

The Errors payload already includes dated failures, per-day call and subagent counts, incidents and one marker day per type. The page has a scorecard, type detail and navigable error examples.

## Goals / Non-Goals

Provide a reproducible descriptive comparison and a short route to evidence. Keep existing marker writes, filters and chart interactions. Do not infer causation or build a new incident classifier.

## Decisions

- Use adjacent calendar days in the payload's day convention. Exclude the marker day because its time is unknown and today because it is incomplete. Use the same length up to 14 days on each side, bounded by the first scoped call and elapsed days. Two weeks covers two weekday cycles when possible. Keep quiet days. A fixed full fortnight would delay every new result.
- Count this type's failures against all tool calls under project, source and subagent scope. Keep independent of page range, noise, tool and bucket, so old or muted markers remain inspectable. Use existing whole-incident spans. Count repeat incidents with at least two failures inside that side.
- Require 200 calls per side and five baseline failures. Keep the existing safeguard that after volume would yield at least five failures at the earlier rate. These thresholds suppress fragile comparisons and do not establish significance.
- Share the outcome model between the detail and the scorecard. Link each side to the recorded incidents, including those outside the current range. Reuse the page's pinned example and history.
- Reuse the open-fix ranking for the headline action. Change only the chart's displayed series and legend through local state. Keep the underlying points, keyboard reading, zoom identity and data table.

## Risks / Trade-offs

- A short history can remain inconclusive. Show the bounds, counts and reason. A change in the mix of work can move the rate independently of the fix.
- Server incidents may cross a boundary. Show whole spans as elsewhere on Errors, but count only failures in the period for repeats.
- The display preference resets when leaving Errors. No new persisted preferences or migration are needed.
