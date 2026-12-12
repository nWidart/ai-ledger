## ADDED Requirements

### Requirement: Choose a local return briefing
The ingest status details SHALL offer a keyboard-accessible **Since your last visit** preference, off by default. The app SHALL keep the preference and comparison record only in this browser, remove them on opt-out and respect opt-out in other tabs. It SHALL make no briefing request while off, send no visit time, use no AI service and store no transcript content or identifiers for this feature.

#### Scenario: Enable and leave
- **WHEN** a user enables the briefing without an earlier snapshot
- **THEN** the app records a baseline silently
- **AND** turning it off removes the baseline and any visible briefing

#### Scenario: Storage is blocked
- **WHEN** the browser refuses storage
- **THEN** the briefing stays off, the control explains why and all dashboards still work

### Requirement: Compare visits once
On a visible app load or return from a hidden tab, the enabled shell SHALL compare the current snapshot with its last successful visit. A missing, invalid or future record SHALL produce no briefing. A failed request SHALL leave the previous record intact. An empty comparison SHALL take no space. A visible briefing SHALL be dismissible and SHALL NOT reappear on navigation, status polling or Refresh within the visit.

#### Scenario: Quiet return
- **WHEN** the answer has no qualifying changes
- **THEN** the app records the new snapshot and shows no briefing

#### Scenario: Dismiss before refreshing
- **WHEN** the user dismisses the briefing and runs Refresh or switches dashboards
- **THEN** it stays dismissed until another visit with material changes

### Requirement: Link material changes to evidence
The shell SHALL label the comparison time and global scope, show at most four links, and preserve Live's viewport layout. It SHALL report an increased waiting count, known error types with at least two failures after the prior visit excluding muted types, fixed noise and Other, and a new or changed Limits alert. Links SHALL open the corresponding dashboards without inheriting unrelated page filters.

#### Scenario: Work needs attention
- **WHEN** the waiting count rises, two new calls fail in the same eligible category and an alert forecasts exhaustion
- **THEN** the briefing links to Live, the repeated type in Errors and the forecast in Limits
- **AND** a later return with an unchanged alert, waiting count and no more failures does not repeat those links

### Requirement: Compare rolling costs
The briefing SHALL report a change of at least $5 and 25% in complete rolling 24-hour usage cost. A rise from zero SHALL need only the dollar threshold.

#### Scenario: Assess a cost change
- **WHEN** estimated 24-hour cost moves from $20 to $15
- **THEN** the briefing links to Cost with both amounts
- **AND** no comparison appears if either period contains unpriced work

## MODIFIED Requirements

### Requirement: Reach a toggletip's link by keyboard and pointer
Tab from a toggletip's button SHALL reach its Learn more link while the text shows, after any controls that precede the link in reading order. A toggletip with a link SHALL still close on Escape, on activating its button again and on a click outside it, and a text opened by hover SHALL stay while the pointer is over it, so the link can be clicked.

#### Scenario: Pointer into the text
- **WHEN** the user rests the pointer on a toggletip with a Learn more link, moves it onto the text and clicks the link
- **THEN** the text stays open while the pointer moves, and the docs page opens in a new tab

#### Scenario: Escape from the link
- **WHEN** focus is on a toggletip's Learn more link and the user presses Escape
- **THEN** the text hides and focus returns to the toggletip's button

#### Scenario: Ingest details include a preference and a link
- **WHEN** the user opens a failed ingest's details and tabs through the controls
- **THEN** focus reaches the available briefing checkbox before the troubleshooting link
