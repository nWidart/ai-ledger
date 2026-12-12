## MODIFIED Requirements

### Requirement: Show context health
The dashboard SHALL show peak context size per session, the number of compactions per session, and tokens spent per user prompt. Activity, its Sessions filter, Judgments and the session sheet SHALL use the same window as Context. They SHALL prefer a positive recorded session window, then a positive window for its peak model in the price table. A session SHALL count as near the limit when its whole-session peak reaches at least 80% of that window. Without a known window or peak it SHALL have no share and SHALL NOT match.

#### Scenario: Session near the limit
- **WHEN** a session records a window of 100,000 tokens and peaks at 80,000, and the price table gives its model a window of 200,000
- **THEN** the count includes it, a matching search with near-limit enabled returns it, and the session sheet uses 100,000 tokens

#### Scenario: Model fallback and unknown size
- **WHEN** two sessions peak at 90,000 with no usable stated window and only the first has a model window of 100,000
- **THEN** the first matches at 90% and the second has no share

## ADDED Requirements

### Requirement: Count test and build runs by known outcome
The test run total in Activity SHALL equal passed plus failed in the same scope, including the previous period. Test counts, session rows and the failed list SHALL use recorded outcomes even without an end time. Calls with unknown outcomes SHALL count as attempts only and SHALL contribute to neither side of the pass rate. With no known outcomes the rate SHALL be unavailable.

#### Scenario: A failure has no end time
- **WHEN** three test calls start in range, one passes, one fails with no end time and one has no result
- **THEN** Activity counts three calls and two test runs, shows 50% passed and lists the failure

#### Scenario: Only pending calls
- **WHEN** no test call in the range has a known result
- **THEN** the run count is zero and the pass rate reads "n/a"
