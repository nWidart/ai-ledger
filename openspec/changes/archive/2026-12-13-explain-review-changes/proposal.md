## Why

A commit count or failure rate can look steady even when projects or error types move in opposite directions. A reader needs to see those movements and follow them to the underlying work.

## What Changes

- Make the Activity headline comparison open a ranked project breakdown of the change in commits.
- Make the Errors change open a breakdown of the error rate by type, with both call volumes and an explicit distinction between percent and percentage points.
- Keep both explanations local and closed until requested.

## Capabilities

### New Capabilities

### Modified Capabilities

- `usage-dashboard`: Account for the previous and current periods' successful commits by project.
- `errors-dashboard`: Explain the change in overall rate using each type's contribution.

## Impact

An additive field on the usage response, two dashboard disclosures, tests, generated fixtures and documentation. No storage migration or new dependencies.
