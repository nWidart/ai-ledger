## Why

Copying a rule leaves the user to explain where to apply it and how to fill in project details. Repeating that work for several errors makes a project review slow.

## What Changes

- Keep the raw line in Errors and add a paste-ready prompt for an agent.
- Offer one prompt for all open rules in a project from Errors and Project, with a preview and a manual copy fallback.

## Capabilities

### New Capabilities

### Modified Capabilities

- `errors-dashboard`: Copy one rule as a task or group the project's open rules.
- `project-page`: Offer the same grouped task from the Errors block.

## Impact

Client-side React controls, tests and user documentation. No store, API or agent integration changes.
