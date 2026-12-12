# Design

## Context

The sticky scope bar measures its own height. Project keeps each data source available during refresh. Context already receives ordered findings, their evidence and matched counts.

## Goals / Non-Goals

Keep a single bar, make the current period explicit and shorten the route to evidence. Preserve the keyboard model, data tables, per-block loading and all shared URL semantics. No new data collection or health score.

## Decisions

- Reuse the validated range in the collapsed bar. Place the link immediately after the project controls in DOM order. Shorten it at intermediate widths instead of wrapping the sticky row.
- Derive a neutral commit difference from the current usage response and expose both sides for comparison in a native disclosure. Suppress stale comparisons during scope changes. Use rows for secondary activity facts instead of hiding them.
- Use the first sorted rule for immediate advice, keeping the existing tip controls and session drawer. The compact tabs reuse the same buttons, links and focus handling.
- Use existing ink and surface tokens for quiet selections. Keep explicit focus and forced-colors treatment.

## Risks / Trade-offs

Long project names compete for horizontal space. Truncate only the displayed name in the bar and keep the full name available. Test at phone widths, the wide-bar breakpoint and desktop in both themes. Check Context with all six rules and Project with a missing baseline.
