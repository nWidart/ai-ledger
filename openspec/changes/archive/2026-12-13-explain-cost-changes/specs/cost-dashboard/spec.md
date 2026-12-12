## ADDED Requirements

### Requirement: Explain the headline change
For bounded views with usage in either window, the headline SHALL expand to a deterministic local summary with increases and decreases ranked separately by magnitude, including one-sided projects. The net and contributions SHALL use unrounded costs. Unknown costs SHALL stay separate, with known amounts accounted for. Empty periods SHALL count as zero. A zero baseline SHALL show a dollar change without division. A wholly unpriced period SHALL have no numeric change.

#### Scenario: Increases and offsets
- **WHEN** a new project adds $10.004, another adds $7.004 and a previous-only project cost $5
- **THEN** the explanation ranks the increases in that order, shows the $5 offset and rounds the net $12.008 to $12.01

#### Scenario: Unpriced side
- **WHEN** one project was priced only before and now has only unpriced requests, while other projects have prices in both windows
- **THEN** its change is unknown and the known previous amount is accounted for separately from comparable movements

#### Scenario: Free baseline
- **WHEN** the previous period was priced at zero and the current estimate is $5
- **THEN** the comparison shows a $5 increase without a ratio

#### Scenario: Scoped decline to no requests
- **WHEN** a selected project and agent had priced requests only in the previous period
- **THEN** the explanation shows a drop to zero, with evidence from that project and agent alone

#### Scenario: No baseline
- **WHEN** the range is All
- **THEN** no comparison or explanation control appears

#### Scenario: Inspect evidence
- **WHEN** a reader expands a project
- **THEN** each window lists up to three costliest session links with their window costs from the same scoped snapshot, and opening one preserves page filters

### Requirement: Distinguish usage and plan scope
The heading SHALL identify the selected agent scope and period alongside its estimate. When the scope includes Grok, the heading and measurement note SHALL explain that a reported cost takes precedence over an estimate from configured model rates. The gauge SHALL identify the calendar month, covered agents and projected usage value.

#### Scenario: Codex plan only
- **WHEN** the estimate covers all agents over 30 days and only Codex has a listed plan with usage
- **THEN** the gauge identifies Codex only and this month separately from the all-agent estimate

## MODIFIED Requirements

### Requirement: Stack the cost chart by project, model or agent
In the cost metric the chart SHALL offer a "Stack by" switch with Total, Project, Model and Agent, Total by default. Total SHALL draw a single neutral series with a day and total in the data table. The choice SHALL be kept in the browser. The switch SHALL NOT show in the tokens metric. A day's total SHALL be the same in every stacking. A one-project view SHALL offer all four options. Chart help SHALL disclose instructions without gating keyboard reading or the data table.

#### Scenario: Fresh chart
- **WHEN** the user has no saved stacking
- **THEN** the chart shows a neutral total and permits keyboard reading and the data table with help closed

#### Scenario: Switch to Model
- **WHEN** the user selects Model
- **THEN** the bars and the legend restack by model, and the tooltip total for each day is unchanged

#### Scenario: Stacking is remembered
- **WHEN** the user selects Agent and reopens the page
- **THEN** the chart stacks by agent

#### Scenario: Tokens metric
- **WHEN** the user shows tokens per day
- **THEN** the "Stack by" switch is not shown

#### Scenario: One-project view
- **WHEN** the view is filtered to one project
- **THEN** the switch offers Total, Project, Model and Agent

### Requirement: Offer the cost chart as a table
Under the cost and tokens chart, a "Show data table" button SHALL expose `aria-expanded` and show a table named for the chart. Each row SHALL show the day and total once, plus series columns for the selected breakdown if any, in the chart's units. The table SHALL follow the stacking and metric, start closed, and render only while open. A day with only unpriced requests SHALL show unknown cost.

#### Scenario: Show the table
- **WHEN** the user selects "Show data table" under the cost chart stacked by Model
- **THEN** a table lists each day with the cost of each model and the day's total, and the button reads "Hide data table"

#### Scenario: Follows the stacking
- **WHEN** the table is open and the user selects Agent
- **THEN** its columns become the agents, and each day's total is unchanged

#### Scenario: Return to Total
- **WHEN** the user switches from a breakdown to Total
- **THEN** the open table shows only Day and Total

#### Scenario: Closed
- **WHEN** the page loads
- **THEN** the table is not in the page
