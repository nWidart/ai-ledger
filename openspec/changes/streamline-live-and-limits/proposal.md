## Why

The Live rail already sorts sessions by who needs a response, but the count sits at the bottom and disappears on phones. A repeated session header and pulse push the newest event down. On Limits, an old reading can look current until the reader checks a separate provider list.

## What Changes

- Surface waiting sessions in every Live view and collapse the selected Stream session's metadata and pulse on phones. Show the latest matching activity right below the compact status.
- Keep the Limits forecast first. Label its account scope, current reading type and age, and pair remaining allowance with reset time. Move chart instructions into accessible help.
- Update the page documentation, checks and release notes.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `live-dashboard` — waiting count, narrow Stream status and latest activity.
- `limits-dashboard` — reading context, reset wording and chart help.

## Impact

Live and Limits page components, scoped styles, tests, synthetic layout checks and documentation. No shell, API, storage, calculation or privacy changes.
