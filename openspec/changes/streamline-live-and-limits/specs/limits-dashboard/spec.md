## ADDED Requirements

### Requirement: Pair forecasts with the age of their readings
Limits SHALL label the account-wide scope and show the binding window's measured or estimated status and last reading age next to the lead, outside its two figures. Each open card SHALL show its own reading type and age alongside its forecast, using its own last snapshot and the response time. Missing readings SHALL be identified without inventing an age. Provider polling warnings SHALL remain visible.

#### Scenario: Old estimate despite a recent poll
- **WHEN** the binding window is estimated from a reading five hours old and a provider poll succeeded five minutes ago
- **THEN** the lead and that card show estimated and the five-hour reading age beside the forecast

#### Scenario: Other open windows
- **WHEN** a second window is measured and a third has no reading
- **THEN** the second card shows measured and its own age and the third says it has no reading

### Requirement: Keep chart instructions in accessible help
Chart navigation instructions SHALL be available from How measured and to keyboard users without a permanent paragraph.

#### Scenario: Find chart controls
- **WHEN** the user opens How measured by keyboard
- **THEN** the help includes how to read a chart with the arrow keys

## MODIFIED Requirements

### Requirement: Show headroom and pace
Each open-window card SHALL show a footer with three fields. Headroom SHALL give the percent left and the time to reset together on one line, naming the reset, with wrapping allowed where necessary to prevent overflow. Pace SHALL give the forecast's pace against the safe pace, per hour under a day, critical when above the safe pace; a window at its limit or without a forecast SHALL show none. Top SHALL give the top project and its share, or "–". Details SHALL give the usual and recent paces and whether the user is ahead of or behind the safe pace.

#### Scenario: Behind pace
- **WHEN** Codex weekly is at 20% with 3.5 of 7 days left and a forecast pace of 10% a day
- **THEN** its footer reads "80% left · resets in 3d 12h" and "10%/d vs 22.9%/d safe", not in the critical style, and its Details say the user is behind pace

#### Scenario: Both paces
- **WHEN** a weekly window's usual pace is 6.8% a day and it used 34% over its last day
- **THEN** its Details give a usual pace of 6.8% a day and this window at 34% a day over its last day

#### Scenario: A short window
- **WHEN** a 5-hour window's forecast pace is 48% a day and its safe pace 480% a day
- **THEN** its footer reads "2%/h vs 20%/h safe"
