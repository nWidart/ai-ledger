## MODIFIED Requirements

### Requirement: Lead with the period's work
The usage dashboard, shown as Activity, SHALL open with the work done in the selected view: its lede SHALL state the commits and the prompts they came from. The page lead SHALL NOT show an estimated cost; cost figures belong to the cost dashboard. When the view has a previous period, the commits SHALL show their change against it, or "unchanged" when both periods read the same.

#### Scenario: Thirty-day view
- **WHEN** the user opens Activity for the last 30 days
- **THEN** the page heading shows the commits and prompts of those 30 days, and no cost figure appears before the attention summary

#### Scenario: Compare with the period before
- **WHEN** the user opens the last 30 days and the 30 days before had 20 commits against 30 now
- **THEN** the headline shows 30 commits with a comparison of 10 more than the previous 30 days

#### Scenario: All time
- **WHEN** the user opens the All range
- **THEN** the headline shows no change

### Requirement: Count sessions and active days
A Sessions vital SHALL state the view's sessions, active days, median session, active time in all and, when recorded, thinking time. A line in Work health SHALL state the share and count of prompts interrupted, with the turns and tool calls per prompt. An active day SHALL be a day with at least one user prompt in the view. When the view has a previous period, the sessions, active days and share interrupted SHALL each show their change, or "unchanged".

#### Scenario: Thirty-day view
- **WHEN** the user opens Activity for the last 30 days
- **THEN** the Sessions vital shows the sessions, active days, median session and active time of those 30 days, the sessions and active days each with their change

#### Scenario: Thinking without model time
- **WHEN** a Claude Code view records thinking but no session records model time
- **THEN** the Sessions vital still states the thinking time

#### Scenario: Requests without a prompt
- **WHEN** a session works on its own on a day with no user prompt
- **THEN** that day is not an active day

### Requirement: Lead with what needs attention
For a view with requests, Activity SHALL highlight one finding after the work chart. Error loops take priority, followed by sessions at 80% or more of their context window, tools failing over 10% of at least 20 calls, then failed test runs. Every finding SHALL offer an action that opens the matching tab. A single disclosure SHALL reveal any remaining findings and their actions. When none is found Activity SHALL say so.

#### Scenario: Error loops present
- **WHEN** the view contains 3 error loops and 1 session near the context limit
- **THEN** the summary leads with the loops and their action, and opening one more finding reveals the session action

#### Scenario: Nothing found
- **WHEN** the view has no error loops, sessions near the limit, flaky tools or failed tests
- **THEN** the attention summary says that nothing needs attention

#### Scenario: A capped loop preview
- **WHEN** the payload includes only the newest loops
- **THEN** the summary counts every loop without attributing them all to the project or tool in the preview

#### Scenario: Phone layout
- **WHEN** a user reads the findings at 320 or 390 pixels wide
- **THEN** each finding uses the full available width with its action below it

### Requirement: Break the work chart down by project
Activity SHALL start with single-colour bars and a matching rate track. When the user turns on By project, Activity SHALL stack the work chart's bars by the projects that have a colour of their own, as the Cost page does, in the project colours used on every page, with every other project and sessions with no project in Other. A view with one project, or with no project that has a colour, SHALL show plain bars.

#### Scenario: Which project got the commits
- **WHEN** the user chooses Commits and enables By project on a view with eight projects, five of which have a colour of their own
- **THEN** each bar stacks those five and an Other segment for the other three

#### Scenario: No coloured project
- **WHEN** none of the view's projects has a colour of its own
- **THEN** the bars are not stacked

#### Scenario: One project
- **WHEN** the project filter names one project
- **THEN** the bars are not stacked

#### Scenario: Toggle while reading
- **WHEN** the user switches the project breakdown on or off
- **THEN** the legend, tooltip, keyboard reading and table follow the bars and the selected days and zoom stay unchanged

### Requirement: Offer the work chart as a table
Under the work chart, a "Show data table" button SHALL expose `aria-expanded` and, when expanded, show a named table with one row per day or week: the chosen measure's total, its parts including Other when By project is active, and errors per 100 tool calls. The table SHALL follow the chosen measure, SHALL be closed on every page load and SHALL NOT be rendered while closed.

#### Scenario: Show the table
- **WHEN** the user chooses Commits with By project and selects "Show data table"
- **THEN** a table lists each day with its commits, by project and in total, and its errors per 100 calls

#### Scenario: Week buckets
- **WHEN** the chart is weekly, because the first session is more than 60 days before today
- **THEN** the table has one row per week, labelled as the chart labels its weeks, including "so far"

#### Scenario: Closed
- **WHEN** the page loads
- **THEN** the table is not in the page

### Requirement: Order the Activity page
Activity SHALL show its view switch first. Its Overview SHALL then show, in this order: the lede, the work chart, the attention summary, the vitals including the prompts interrupted line, the workbench tabs, then the activity calendar. Its filters are in the scope bar above the page. Overview SHALL have no section index.

#### Scenario: Chart before the vitals
- **WHEN** the user opens Activity for a view with activity
- **THEN** the work chart comes before the attention summary and vitals, and the tab list comes after the vitals

#### Scenario: The switch leads
- **WHEN** the user opens Activity
- **THEN** the view switch comes before the lede

#### Scenario: The calendar comes last
- **WHEN** the user opens Activity's Overview
- **THEN** the activity calendar comes after the workbench tabs

#### Scenario: Phone trend
- **WHEN** the default 30-day view with activity opens at 390 pixels wide and normal text size
- **THEN** work bars are visible within the first 600 pixels and chart keyboard instructions are available through How measured

### Requirement: Preview error loops and failed test runs
The Loops and tests tab SHALL show the five newest error loops and the five newest failed test runs, each list headed with its count and followed by a button with `aria-expanded` when it holds more. The button SHALL read "Show all N", or "Show the 50 newest" when the view holds more than the payload's 50, and SHALL expand the list in place to every row the payload carries.

#### Scenario: More loops than the preview
- **WHEN** the view has 12 error loops and the user opens Loops and tests
- **THEN** 5 loops show, and "Show all 12" shows the rest

#### Scenario: More runs than the payload
- **WHEN** the view has 60 failed test runs
- **THEN** the button reads "Show the 50 newest"

#### Scenario: Open a failure
- **WHEN** the user reads either preview on a phone or laptop
- **THEN** Open in Errors is visible with the session without horizontal scrolling and opens the first failure of a loop or the failed run
