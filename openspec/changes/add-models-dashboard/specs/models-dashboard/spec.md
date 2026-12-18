## ADDED Requirements

### Requirement: Compare local model use

Models SHALL offer Compare, Head to head and Trends under the same project, local date range, source and automated filters. It SHALL offer a workload filter when local workload rules exist, using the existing session classification including unmatched sessions. The URL SHALL restore the view, metric, unit, workload, effort grouping and selected pair. Models SHALL make no external data request and SHALL explain that differences in task mix limit comparisons.

#### Scenario: Revisit a workload
- **WHEN** a reader opens a copied Trends URL for review work in project A over seven days with automation off
- **THEN** the chart, table and evidence include only matching non-automated sessions in that scope

#### Scenario: No configuration
- **WHEN** no workload rules exist
- **THEN** all otherwise eligible sessions remain available without a workload selector

### Requirement: Attribute work once

A task SHALL mean one recorded user prompt through, but excluding, the next prompt in the same session. Models SHALL count main requests by timestamp and tools by start, and assign uniquely linked helper work once to the initiating prompt. Models SHALL report unlinked work, tied prompt boundaries and prompts without main requests separately from ranked observations.

#### Scenario: An ambiguous boundary
- **WHEN** two prompts in a session have identical timestamps
- **THEN** neither receives the disputed calls and coverage reports the ambiguity

#### Scenario: A helper crosses a boundary
- **WHEN** a prompt at 23:59 starts a linked helper that costs $2 after midnight, the main call costs $1 and another prompt starts at midnight
- **THEN** the first day's task costs $3 under the first main model and the second task excludes that helper

### Requirement: Group by model and effort

Only a single known main model SHALL qualify for a model row. Multiple main models or missing identities SHALL be shown separately. Optional effort grouping SHALL separate known settings, mixed effort and unknown effort. Use the local day of the first prompt for each whole unit. A session SHALL qualify only if all its tasks qualify for the same model.

#### Scenario: A switch between prompts
- **WHEN** two tasks in one session use different main models
- **THEN** each model gets its own task and the session appears as mixed in session mode

#### Scenario: A switch within a prompt
- **WHEN** a task has main requests from two models and another prompt has no main request
- **THEN** coverage shows one mixed task and one unanswered prompt and neither creates a ranked task

### Requirement: Measure cost, time and friction consistently

Models SHALL offer Cost estimates, elapsed time from prompt start to last attributed request or tool result, total tokens per Cost, failed tool calls, interruptions and retry time per task or session. Session values SHALL sum task values. Retry time SHALL use Errors incident durations assigned once by first failure. Models SHALL label elapsed time as observed, exclude missing endpoints and distinguish estimates from subscription charges.

#### Scenario: An interrupted request
- **WHEN** a single prompt marked interrupted has two failed calls and one successful call
- **THEN** its task records one interruption and two failed calls

#### Scenario: Time between prompts
- **WHEN** the last result arrives 12 seconds after a prompt and the next prompt follows an hour later
- **THEN** observed time for the first task is 12 seconds

### Requirement: Show measurement coverage

Models SHALL reuse Cost pricing. Cost distributions SHALL exclude units containing any unpriced request. Each figure SHALL show contributing and eligible counts, distinguish zero from unavailable and flag fewer than five observations.

#### Scenario: A partial price
- **WHEN** three tasks have costs of $0, $4 and a known $1 plus an unpriced call
- **THEN** the median cost is $2 with two of three contributing, a small-sample warning and all three still eligible for token counts

### Requirement: Respect metric denominators

Models SHALL offer pooled cost per successful commit across fully priced units including those without commits, cache reads divided by all input tokens, and output tokens per second of recorded model time. Speed SHALL use only whole sessions with a single known model across all requests including helpers and positive model time, applying the same restriction to effort when split. It SHALL label this session basis. A zero denominator SHALL yield unavailable.

#### Scenario: Include work without a commit
- **WHEN** two fully priced tasks cost $6 and $4 and only the second records two successful commits
- **THEN** cost per commit is $5

#### Scenario: Missing model timing
- **WHEN** one qualifying session records 100 output tokens in two seconds of model time and another records 900 tokens without timing
- **THEN** speed is 50 tokens per second from one session

### Requirement: Explore model comparisons and evidence

Compare SHALL default to a scatter plot of median estimated task cost horizontally and median observed task time vertically, using the same jointly measured tasks on both axes with area proportional to their count. A selector SHALL offer a ranked chart for each individual metric.

#### Scenario: Compare task volume
- **WHEN** two groups have four and eight jointly measured tasks
- **THEN** the second dot has twice the area of the first

#### Scenario: Different coverage on each axis
- **WHEN** a model has priced tasks but none with measured elapsed time
- **THEN** it has no scatter dot, the table explains the gap and choosing cost alone reveals its priced tasks

### Requirement: Inspect model statistics

A sortable table SHALL show model names, counts, medians and p90 for distributions and pooled values for ratios. Missing values SHALL sort last either way. Charts SHALL support keyboard and touch, stable model colours and text alternatives. Selecting a model SHALL reveal the contributing sessions for the current metric and open their existing session sheets on selection.

#### Scenario: Inspect evidence
- **WHEN** a keyboard user selects a cost row and opens a contributing session
- **THEN** the session sheet opens over Models and closing it preserves the comparison

### Requirement: Compare two groups and follow trends

Head to head SHALL compare two distinct model or model-effort groups on the same scope, showing values, counts, second minus first and percentage change relative to the first where defined. It SHALL offer a breakdown by configured workload.

#### Scenario: One side drops out
- **WHEN** the project filter removes all tasks of the second model
- **THEN** its name remains selected with no data and the differences are unavailable

#### Scenario: Compare efforts
- **WHEN** two efforts of one model have median costs of $0 and $2
- **THEN** the difference is +$2 and the percentage is unavailable

### Requirement: Follow daily trends

Trends SHALL show daily values for the selected metric and daily share of eligible tasks by model, with sample counts and gaps for unavailable values. Both views SHALL expose the underlying values in a table and keep chosen groups visible when filters remove their data.

#### Scenario: No observations on Tuesday
- **WHEN** a model has recorded task durations on Monday and Wednesday only
- **THEN** Tuesday has a gap in elapsed time and the table reports no contributing tasks
