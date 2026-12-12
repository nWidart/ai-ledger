## ADDED Requirements

### Requirement: Surface sessions waiting for the user
Live SHALL show the filtered count of sessions likely waiting for approval or in your turn near the page heading in Stream, Wall and Tree when positive. The corresponding groups SHALL remain first and visually distinguished without relying on colour alone. The count SHALL NOT change the selected session.

#### Scenario: Another session waits
- **WHEN** one listed session likely needs approval, another awaits a prompt and a third is selected and working
- **THEN** the header shows two waiting for the user and the working session remains selected

#### Scenario: No session waits
- **WHEN** a filter leaves only working sessions
- **THEN** the waiting count disappears from the page header

### Requirement: Collapse Stream status on phones
Below 721 pixels wide the Stream session heading and state SHALL form one keyboard-operable disclosure, closed initially for each selection. It SHALL reveal the project, branch, source, model and status strip including the pulse. The sheet link SHALL remain reachable. Directly below the collapsed row, a quiet summary SHALL show the latest event or lane selected by Follow after filtering, without raw prompt or reply text. The log SHALL keep its order and Follow behavior.

#### Scenario: Follow a session on a phone
- **WHEN** the newest matching tool call is in a lane above the final row
- **THEN** the collapsed status is followed by that call's summary and the log retains its chronological order

#### Scenario: Toggle by keyboard
- **WHEN** the user presses Enter on the closed session status and then Space on the same button
- **THEN** the metadata, figures and pulse appear and then collapse with focus still on the control

## MODIFIED Requirements

### Requirement: Title the stream
The stream SHALL show the selected session's title as a heading above its project, branch, source and model. With no title, the heading SHALL be the project. Below 721 pixels wide the heading SHALL remain visible while the metadata sits in the expandable status.

#### Scenario: Session with a custom title
- **WHEN** the followed session was renamed "release notes" with `/rename`
- **THEN** the stream's heading is "release notes", with the project and branch below it

#### Scenario: Session with no title
- **WHEN** the followed session is a Codex session with no title, in project `foo`
- **THEN** the stream's heading is "foo", followed by its branch, source and model

### Requirement: Show the session's status strip
Above the stream, under its head, the page SHALL show a strip about the selected session's conversation only, in two rows. In Stream below 721 pixels wide this strip SHALL appear only while the session status is expanded. The first row SHALL show the state and its detail, then the cost, the tool calls, the errors as a number in the error color when above zero, and the cache-read share with a toggletip. The strip SHALL NOT show plan limits, the working directory or Copy resume.

#### Scenario: Plan limit near full
- **WHEN** the session's source has a 5-hour limit at 86% and the session's working directory is known
- **THEN** the strip shows no plan limit, no directory and no Copy resume

### Requirement: Fit the page to a narrow screen
Below 721 pixels wide, the rail SHALL be one row of entries that scrolls sideways inside itself, with its group headings for screen readers, and the page SHALL NOT scroll sideways. When expanded, the strip's second row SHALL stack its columns, and the pulse's readout SHALL open under the strip and wrap within it. At 390x844 the first event of the stream SHALL be on the first screen.

#### Scenario: Phone with eight sessions
- **WHEN** the user opens a session on a 390x844 screen with 8 active sessions
- **THEN** the page has no sideways scroll, and the stream's first event shows without scrolling

#### Scenario: Pulse readout on a phone
- **WHEN** the user expands the status, focuses the pulse on a 390x844 screen and presses End
- **THEN** the readout shows within the screen, and the page has no sideways scroll

### Requirement: Show context and pulse in the strip's second row
The strip's second row SHALL hold two columns of equal width: Context, a readout of the context over its window, its percent and, when above zero, its compactions, above a meter as wide as the column with a mark at each compaction; and Last 10 min, the pulse as wide as its column. Below 721 pixels wide, and in a pinned stream on the Wall, the two columns SHALL stack.

#### Scenario: Context near full
- **WHEN** the session uses more than 80% of its context window: the window the session states (Codex), else its model's window in the price table
- **THEN** the strip's context meter shows the warning color

#### Scenario: Context readout
- **WHEN** the session uses 119,500 tokens of a 1,000,000-token window and has compacted twice
- **THEN** the Context column reads "119.5k / 1.0M · 12% · 2 compactions" above its meter, and with no compaction it reads "119.5k / 1.0M · 12%"

#### Scenario: Unknown window
- **WHEN** the model's context window is not known
- **THEN** the strip shows the context in tokens and says the window is not known, with no meter

#### Scenario: Pulse width
- **WHEN** the user opens a session in a 1440x900 or a 1280x800 window
- **THEN** the pulse is at least 200 pixels wide and fills its column

#### Scenario: Strip on a phone
- **WHEN** the user expands the status of a session on a 390x844 screen
- **THEN** the Context column shows above the Last 10 min column, and the page has no sideways scroll
