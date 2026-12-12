## ADDED Requirements

### Requirement: Explain the change in commits by project
Activity SHALL let the reader expand the headline comparison to see successful commit counts for both periods by project, ordered by largest absolute change with a signed difference and a total. A project with commits on only one side SHALL have zero on the other. The breakdown SHALL respect the headline scope and offer a way to open the corresponding current named project.

#### Scenario: Offsetting changes
- **WHEN** one project gains five commits, another loses four and the reader opens the comparison
- **THEN** the first row shows a gain of five, the second a loss of four and the total a gain of one

#### Scenario: No requests in the selected period
- **WHEN** a project had four commits in the preceding period and no model requests in the selected period
- **THEN** the comparison still shows the current commit count, including zero, and its difference from four

#### Scenario: No preceding period
- **WHEN** the reader selects All time
- **THEN** no commit comparison control appears
