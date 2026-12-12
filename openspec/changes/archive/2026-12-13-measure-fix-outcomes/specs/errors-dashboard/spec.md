## MODIFIED Requirements

### Requirement: Score the applied fixes

Where to start SHALL list every recorded fix, newest first, in a table "Applied fixes" with its type, date, before and after rates and the same result as the type detail. Each row SHALL offer the comparison even when the type has no errors in the view. A type with errors in the view SHALL open from its name. With no marker the table SHALL be absent.

#### Scenario: Two fixes

- **WHEN** fixes are recorded for `tests` on Nov 8 and `edit_unread` on Oct 25 and only `tests` has errors this week
- **THEN** the table lists them in that order, both offer comparisons and the tests name opens its detail

#### Scenario: No fix

- **WHEN** no fix is recorded
- **THEN** Where to start shows no Applied fixes table

## ADDED Requirements

### Requirement: Compare matched periods around a marker

"Did the fix help?" SHALL compare equally many calendar days immediately before and after the marker, excluding the marked day and today. Each period SHALL be at most 14 days, shortened to the available days from the first scoped call and through yesterday. Only project, source and subagent filters SHALL apply. Both calls and failures SHALL count by the call’s start day, excluding records without a start time.

#### Scenario: A recent marker

- **WHEN** the marker is Nov 4, today is Nov 7 and calls go back to October
- **THEN** the comparison covers Nov 2–3 and Nov 5–6, excluding calls and errors on Nov 4 and Nov 7

#### Scenario: An older marker

- **WHEN** each side has more than two weeks of history and the page shows the last seven days
- **THEN** the comparison uses 14 days per side and can open incidents outside the seven days

### Requirement: Show the evidence for each period

Each side SHALL show dates when available, failures of this type, all tool calls, errors per 100 calls (absent without calls), incidents, incidents with multiple failures in that period, and whole incident time lost. The user SHALL be able to inspect incidents from either side. The page SHALL explain that a rate change cannot show cause.

#### Scenario: Repeated attempts

- **WHEN** three failures form two incidents in one period, with two failures in the first
- **THEN** that side counts one repeated incident and sums both incident spans once each

### Requirement: Withhold comparisons on small samples

The result SHALL say "Insufficient data" and explain why unless there are at least 200 calls on each side, five failures before and enough calls after to expect five failures at the before rate. With sufficient volume it SHALL report only whether the rate is lower, higher or unchanged.

#### Scenario: A quiet period

- **WHEN** 20 of 1,000 calls failed before and 249 calls followed
- **THEN** the result is insufficient and shows the need for 250 calls after

#### Scenario: No recurrence

- **WHEN** 20 of 1,000 calls failed before and none of 250 after
- **THEN** the result is Rate lower

### Requirement: Promote the most costly open fix

The summary SHALL offer the first Where to start open fix before the chart, with its type, failed count, measurable lost time and an action to focus its incidents. The action SHALL show the full recommended range, clearing narrower list filters and a bucket if present. No eligible fix SHALL mean no recommendation.

#### Scenario: More costly retries

- **WHEN** an eligible type lost 20 minutes in three errors and another lost one minute in four
- **THEN** the first appears by the headline and its action opens its incidents

### Requirement: Offer the type breakdown on demand

The rate chart SHALL start with a single total bar color when no type is selected, concise visible help and an explicit breakdown control. The breakdown SHALL restore the type layers and interactive legend. Switching SHALL preserve type and bucket selections, keyboard reading, zoom, fix markers and the full data table.

#### Scenario: Switch while reading

- **WHEN** a user turns the breakdown on and off while a bucket and type are selected
- **THEN** the selected bucket and type remain selected and the chart data table still lists the type counts
