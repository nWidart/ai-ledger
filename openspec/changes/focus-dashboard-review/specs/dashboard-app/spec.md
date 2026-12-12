## MODIFIED Requirements

### Requirement: Collapse the scope bar on narrow screens
On a narrow screen the scope bar SHALL be one row: a Filters button, named with how many of the page's filters are off their default and showing that count, then the applicable time range even at its default, and, with a project picked, the project and its overview link where available. The button SHALL open the page's filters over the page, so nothing on it moves. A filter change SHALL keep them open and focus on the control; Escape SHALL close them and return focus to the button.

#### Scenario: A phone with filters set
- **WHEN** the user views Cost for `foo` and the last 7 days on a phone 390px wide
- **THEN** the bar is one row, no taller than the navigation, with "Filters" showing 2, 7d, `foo` and Overview, and the page does not scroll sideways

#### Scenario: Change the range
- **WHEN** the user opens Filters on a phone and picks 7d
- **THEN** the filters stay open, focus stays on 7d, and the button's count follows

#### Scenario: Close
- **WHEN** the user presses Escape in the open filters
- **THEN** they close and focus is on the Filters button

#### Scenario: Only the page's filters count
- **WHEN** the user views Limits on a phone with `project=foo`, `range=7` and `source=codex` in the URL
- **THEN** the button says one filter is set: Limits shows only the source

### Requirement: Keep one keyboard order through the bars
With the filters expanded in the wide bar, Tab SHALL reach the navigation, then the scope bar's controls in this order: project, clear project, Project overview, range, source, automated, then the page. Skip to content SHALL still move focus to the page heading. Changing a filter SHALL keep focus on the control that changed it.

#### Scenario: Cost
- **WHEN** the user tabs past the navigation's last control on Cost with a project picked
- **THEN** focus moves to the project picker, then Clear project filter and Project overview before the range

#### Scenario: Limits
- **WHEN** the user tabs past the navigation's last control on Limits
- **THEN** focus moves to the source filter's first choice

#### Scenario: Skip to content
- **WHEN** the user activates Skip to content on any page
- **THEN** focus moves to the page heading, past both bars
