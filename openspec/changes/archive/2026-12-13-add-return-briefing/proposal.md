## Why

After time away, finding what needs attention means checking several dashboards. A short, optional summary should let someone decide where to look without putting private session content on screen.

## What Changes

- Offer **Since your last visit** in the ingest status details, off by default.
- On return, show only material changes across projects, with one-click links to Live, Errors, Limits and Cost. Allow dismissal without turning the feature off.
- Compare snapshots in the browser. Add a read-only aggregate endpoint with no visit parameter and no transcript text.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `dashboard-app` gains an optional return briefing and its local preference.

## Impact

The app shell, status popover, aggregate queries, tests and documentation change. There is no new dependency, store migration, model call or external service.
