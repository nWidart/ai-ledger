## MODIFIED Requirements

### Requirement: Show what the store measured on a session card
A session card SHALL show one line of figures measured from the session's stored transcript over the whole session. It SHALL show estimated cost, peak context as a share of the session window and failed tool calls. The window SHALL be the positive size recorded by the session, else the positive window of its peak model in the price table, else unknown. A figure the store does not know SHALL be left out, and a session with no transcript SHALL show no such line. A peak at 80% or more and a failed call SHALL be marked. The line SHALL be apart from the model's summary and SHALL NOT be tagged model-judged.

#### Scenario: A stored session
- **WHEN** a session cost $4.20, peaked at 62% of its window and had 1 failed tool call
- **THEN** its card shows "$4.20 · peak context 62% · 1 tool error"

#### Scenario: Recorded window differs from the model default
- **WHEN** a session peaked at 80,000 tokens, recorded a 200,000-token window and its model has a 100,000-token default
- **THEN** its card shows 40% and leaves the peak unmarked

#### Scenario: No transcript
- **WHEN** a facet's session has no transcript in the store
- **THEN** its card shows no such line

#### Scenario: No price
- **WHEN** no request of a session is priced
- **THEN** the line leaves the cost out and keeps the other figures
