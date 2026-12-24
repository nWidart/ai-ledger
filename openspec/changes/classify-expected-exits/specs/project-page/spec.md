## ADDED Requirements

### Requirement: Leave expected results out of the project's errors
The project's errors block SHALL leave noise and muted types out, as Errors does by default, and SHALL say so.

#### Scenario: Failing tests
- **WHEN** `foo` has 40 failed calls in the view, 25 of them of the type "Tests / build / lint failed"
- **THEN** the block counts 15 failed calls, does not list that type and says that expected results are left out
