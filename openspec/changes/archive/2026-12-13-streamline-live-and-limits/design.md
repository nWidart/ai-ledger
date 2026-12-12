## Context

The filtered Live list already drives the tab count. Follow already selects the latest drawn event across lanes. Each Limits window supplies its own measurement flag and snapshot time, which can differ from provider polling information.

## Goals / Non-Goals

Make attention, latest activity and forecast confidence readable at a glance. Preserve chronological logs, Full text boundaries, view selection, Wall pins, Tree navigation and all chart controls. Leave shared navigation, other dashboards and forecast math alone.

## Decisions

- Reuse the tab count and the existing state groups. Keep the newest-session default and user selection steady when another session starts waiting.
- At the rail's phone breakpoint, show one keyboard-operable heading disclosure per selected session. Keep the sheet link reachable. Expand the existing metadata and strip in place and leave the log mounted across toggles. A compact summary follows the same target as Follow, including filtered and folded lanes. Reversing the log would change scroll and keyboard semantics.
- Show a window's own reading age relative to the payload time beside the binding forecast and on every card. Label missing readings explicitly. Keep provider diagnostics separate since a successful poll may be newer than a window's last reading.
- Give headroom room for an explicit reset on narrow cards. Keep keyboard directions in How measured and accessible chart labels. Use existing theme tokens.

## Risks / Trade-offs

- The latest summary repeats a small part of the log. Limit it to phones, omit raw message text and keep it outside live announcements.
- Controls can disappear on collapse. Keep the disclosure focused and test navigation from other views, long titles and narrow widths.
- A reading can age between refreshes. Use the same time as the forecast and remaining duration so the figures refer to one snapshot.

## Verification and rollback

Use synthetic fixtures to check filtering, disclosure, reading age, missing readings and responsive layouts. Run web and site checks and strict OpenSpec validation. Reverting the presentation change requires no data migration.
