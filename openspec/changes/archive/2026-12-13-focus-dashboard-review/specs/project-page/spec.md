## MODIFIED Requirements

### Requirement: Reach the Project page from the project sheet and the filter row
The project sheet SHALL offer "Open project page", which opens the Project page for its project with the page's filters and closes the sheet. With a project filter set, the scope bar of every page with a project picker, except the Project page, SHALL show a "Project overview" link beside the picker that opens the Project page with the same view, named "Project overview for <project>", on narrow screens too. The visible label MAY shorten to “Overview” where space is tight. Project names in tables SHALL keep opening the project sheet.

#### Scenario: From the sheet
- **WHEN** the user has the project sheet of `foo` open on Cost for the last 7 days and chooses "Open project page"
- **THEN** the Project page opens on `foo` for the last 7 days with no sheet open

#### Scenario: From the filter row
- **WHEN** the user views `foo` on Errors for the last 7 days and follows Project overview beside the picker
- **THEN** the Project page opens on `foo` with the same range and source

#### Scenario: Name for assistive technology
- **WHEN** a screen-reader user lists the links of the Errors page while `foo` is the project filter
- **THEN** one link reads "Project overview for foo"

#### Scenario: On the Project page
- **WHEN** the user views `foo` on the Project page
- **THEN** the scope bar shows no overview link, and keeps the project picker and its clear button

#### Scenario: No project filter
- **WHEN** the user views Errors with no project filter
- **THEN** the scope bar shows no overview link

#### Scenario: Limits
- **WHEN** the user views Limits with `project=foo` in the URL
- **THEN** the scope bar shows no project picker and no overview link

### Requirement: Show the project's activity
The page SHALL open its left column with an Activity block of the project's prompts, commits, active days, requests (with those from the main thread), median session, estimated cost per prompt, turns per prompt and interrupted prompts, each equal to the Activity dashboard's figure for the view, or not available. Prompts, commits and active days SHALL have priority over the supporting figures. With sessions active now, the block SHALL say how many and link to Live filtered to the project. The block SHALL link to Activity filtered to the project.

#### Scenario: Figures of the view
- **WHEN** `foo` has 120 prompts and 9 commits over the last 30 days
- **THEN** the Activity block shows 120 prompts and 9 commits

#### Scenario: Sessions active now
- **WHEN** two sessions of `foo` are active
- **THEN** the Activity block reads "2 sessions active now" and the link opens Live showing only `foo`

## ADDED Requirements

### Requirement: Explain the project comparison

When the current project has activity and a comparable preceding period, the header SHALL summarize the change in commits and offer the figures for both periods, including prompts and sessions. The comparison SHALL follow the selected scope, stay neutral about whether more commits are better and disappear when there is no comparison.

#### Scenario: Compare a project
- **WHEN** the current view has 23 commits and the previous one had 19
- **THEN** the header reports 4 more commits and the reader can inspect both counts

#### Scenario: All time
- **WHEN** the user switches to all time
- **THEN** no previous period comparison appears
