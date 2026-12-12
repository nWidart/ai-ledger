## MODIFIED Requirements

### Requirement: Draw a lone line in the system text color under forced colors
In a forced-colors mode, a chart drawn by the shared chart component SHALL draw a line that is the only line on its track in the system text color. A dot on that line SHALL be in the system text color too. A hollow dot SHALL have a page-colored center in a text-colored ring.

#### Scenario: Work chart's rate line in high contrast
- **WHEN** forced colors is on and the work chart is drawn
- **THEN** the rate line is in the system text color, and a hollow dot on it has a page-colored center in a text-colored ring

#### Scenario: Turning forced colors off
- **WHEN** the user turns forced colors off while the work chart is shown
- **THEN** the rate line takes the work chart's neutral color again, without a reload
