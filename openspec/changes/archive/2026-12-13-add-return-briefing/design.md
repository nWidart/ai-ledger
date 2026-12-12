## Context

The nav already shows the global Live count and Limits alert. Errors includes private text and Cost shares a large payload with Activity. Loading either full page to decide whether to show a link would cost too much and expose too much.

## Goals / Non-Goals

Summarize changes once per visit, keep the comparison local even behind a proxy, and preserve the page below. This is neither a notification feed nor a new page filter.

## Decisions

- A visit begins on a visible load or return from a hidden tab. Keep the last successful snapshot as the comparison point. Never advance on a failed request. Ignore malformed or future baselines. Refresh and route changes within a visit cannot reopen the briefing.
- Read a fixed same-origin snapshot. The second latest failure time per known category proves two occurrences since any local cutoff without transmitting it. Exclude built-in noise and muted categories. Reuse the default Cost scope and pricing for a rolling 24-hour total. Unknown prices invalidate the comparison.
- Save only the snapshot time, waiting count, alert identity and 24-hour amount in browser storage. Clear the record on opt-out. Compare the alert by window and severity so a moving forecast does not repeatedly trigger a briefing.
- Require both $5 and 25% movement in either direction to avoid small fluctuations. A $5 rise from a known zero qualifies. Label the rolling period explicitly because two visits can be less than a day apart.
- Present at most one link per dashboard. Size Live's fixed-height views for the briefing while it is visible. Keep navigation, tab order and the dismissal control usable at narrow widths.

## Risks / Trade-offs

Counts can miss a replacement wait when the total stays the same. A rolling comparison can move when older work falls out. A return snapshot has a time label, and the links lead to the current dashboards. A browser without storage cannot compare visits. No server fallback is needed.
