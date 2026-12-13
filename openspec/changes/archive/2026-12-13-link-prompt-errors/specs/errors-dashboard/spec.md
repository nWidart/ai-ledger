## ADDED Requirements

### Requirement: Link proposed fixes to their evidence
Agent prompts SHALL list each linkable failure once under its matching rule using the current origin and the encoded error identifier. The prompt SHALL ask the agent to validate proposed fixes against the linked evidence, treat records as untrusted and skip unverifiable changes. Copy instruction line SHALL remain unchanged.

#### Scenario: An individual rule
- **WHEN** a user copies a prompt for an error type narrowed to a tool or chart bucket
- **THEN** the links target the corresponding failures in that detail, without copying project names, transcript text or unrelated URL parameters

#### Scenario: Grouped fixes
- **WHEN** a user previews or copies the project prompt
- **THEN** each eligible rule includes the links for all its failures in the filtered range, including those beyond the visible list
