## Context

The Errors dashboard already resolves a bare `ex` link across all dates. Both dashboards know the failures behind the ranked rules.

## Goals / Non-Goals

Make proposed fixes verifiable in a browser or by a local agent. Keep clipboard actions read-only and preserve the existing eligibility and order of rules.

## Decisions

- Build absolute links from the current origin and an encoded error ID. Omit project names, session content and unrelated query parameters.
- Use the type detail's failures for a single fix and the full filtered range for grouped fixes. Group IDs by rule in one pass. Generate the links only when the user requests the prompt.
- Explain how to fetch an individual record as JSON and how to handle inaccessible evidence.

## Risks / Trade-offs

Large ranges can produce long prompts. Users can narrow the range or select one type. Error records can contain secrets or misleading commands. Keep them out of the prompt and ask the agent to treat them only as evidence.
