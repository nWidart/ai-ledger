## MODIFIED Requirements

### Requirement: Show tests and commits of shell tools
For a shell tool, the sheet SHALL show its test runs, the share that passed, and its commits. As in Activity, the test total SHALL count only known passes and failures, regardless of end time. With no known outcomes the pass rate SHALL be unavailable.

#### Scenario: Shell tool
- **WHEN** the user opens the inspector for `Bash`
- **THEN** the sheet shows the test runs, the test pass rate and the commits made through `Bash`

#### Scenario: Pending and untimed tests
- **WHEN** one shell test passed with no end time and another is awaiting a result
- **THEN** the sheet counts two calls, one test run and a 100% pass rate

#### Scenario: Other tool
- **WHEN** the user opens the inspector for `Read`
- **THEN** the sheet shows no test or commit section
