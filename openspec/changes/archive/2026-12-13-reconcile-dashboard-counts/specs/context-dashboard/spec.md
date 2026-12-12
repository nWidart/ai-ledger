## MODIFIED Requirements

### Requirement: Tip about sessions near the limit
The near-limit rule SHALL fire, as critical, when a session in the view peaked at 80% or more of its window. Context and Activity SHALL both use the session's positive stated window, else the price table's positive window for the peak model, else unknown. An unknown window SHALL never match. The evidence SHALL give the count of such sessions and the highest share, and the advice SHALL say to start the next task in a new session.

#### Scenario: Session at 85%
- **WHEN** a session peaked at 85% of a 200,000 window
- **THEN** the tip is shown as critical and that session matches it

#### Scenario: Stated window
- **WHEN** a Codex session states a 258,400-token window and peaked at 90% of it
- **THEN** the tip and Activity both count it against the stated window even if the price table gives a different size

#### Scenario: Unusable size
- **WHEN** the stated size is zero and the peak model has no known window
- **THEN** the session has no window share and does not trigger the tip
