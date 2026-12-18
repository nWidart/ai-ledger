## MODIFIED Requirements

### Requirement: Shared navigation
Every dashboard page SHALL show the same navigation with Live, Limits, Activity, Cost, Models, Context and Errors entries, mark the current page, and keep the selected project, time range, source and automated choice when switching pages. The entries SHALL be tabs, or, on narrow screens, links in the page chooser; the same rules apply to both.

#### Scenario: Switch from Usage to Errors
- **WHEN** the user views project `foo` for the last 30 days on Activity (`/usage`) and clicks Errors
- **THEN** the errors dashboard opens filtered to `foo` and the last 30 days

#### Scenario: Switch from Activity to Cost
- **WHEN** the user views project `foo` for the last 30 days on Activity and clicks Cost
- **THEN** the cost dashboard opens filtered to `foo` and the last 30 days

#### Scenario: Switch from Cost to Context
- **WHEN** the user views project `foo` for the last 30 days on Cost and clicks Context
- **THEN** the Context page opens filtered to `foo` and the last 30 days

#### Scenario: Switch from Cost to Limits
- **WHEN** the user views Codex for the last 30 days on Cost and clicks Limits
- **THEN** the Limits page opens filtered to Codex and the last 30 days

#### Scenario: Switch from Cost to Insights
- **WHEN** the user views project `foo` for the last 30 days on Cost, clicks Activity, then picks Judgments in its view switch
- **THEN** the navigation has no Insights entry, and the Judgments view opens filtered to `foo` and the last 30 days, showing what Insights showed

#### Scenario: Through Live and back
- **WHEN** the user views project `foo` for the last 30 days on Cost, clicks Live, then clicks Cost
- **THEN** Live shows only `foo` sessions, and Cost opens again on `foo` and the last 30 days

#### Scenario: Switch from the page chooser
- **WHEN** the user views project `foo` for the last 30 days on Cost on a phone, opens the page chooser and picks Errors
- **THEN** the errors dashboard opens filtered to `foo` and the last 30 days

### Requirement: Open Activity by default
The app SHALL serve Activity at `/usage`, Cost at `/cost`, Models at `/models`, Context at `/context`, Errors at `/errors`, Limits at `/limits`, Live at `/live` and the Project page at `/project`, and SHALL send `/` to Activity. It SHALL still answer `/insights`, which opens Activity's Judgments view.

#### Scenario: Open the app root
- **WHEN** the user opens `http://127.0.0.1:8765/`
- **THEN** the Activity page opens

#### Scenario: Open Limits directly
- **WHEN** the user opens `http://127.0.0.1:8765/limits`
- **THEN** the Limits page opens

#### Scenario: Open Context
- **WHEN** the user opens `http://127.0.0.1:8765/context`
- **THEN** the Context page opens

#### Scenario: Open Insights
- **WHEN** the user opens `http://127.0.0.1:8765/insights`
- **THEN** Activity opens on its Judgments view, at `/usage?view=judgments`

#### Scenario: Open Live
- **WHEN** the user opens `http://127.0.0.1:8765/live`
- **THEN** the Live page opens

#### Scenario: Open a project's page
- **WHEN** the user opens `http://127.0.0.1:8765/project?project=foo`
- **THEN** the Project page opens on `foo`

### Requirement: Exclude automated sessions by default
Every page with the automated filter (Activity in both its views, Cost, Models, Context, Live and Project) SHALL leave out automated sessions from every figure, chart and table, and SHALL offer a control to include them. Errors and Limits SHALL NOT show the control. The choice SHALL be kept in the page URL and carried across pages. A project filter that names an automated project SHALL include that project's sessions; naming `(temp)` SHALL NOT include its automated sessions.

#### Scenario: Default view
- **WHEN** the store holds 631 `observer-sessions` sessions and 872 other sessions in the last 30 days
- **THEN** Activity counts 872 sessions for that range and `observer-sessions` does not appear in its tables or the project picker

#### Scenario: Include automated sessions
- **WHEN** the user turns on the control to include automated sessions
- **THEN** Activity counts 1,503 sessions, `observer-sessions` appears in its tables, and the URL records the choice

#### Scenario: Filter names an automated project
- **WHEN** the user opens Activity with `?project=observer-sessions` and the control off
- **THEN** Activity shows the `observer-sessions` sessions, and the project picker shows `observer-sessions` as the selected project

#### Scenario: Context leaves automated sessions out
- **WHEN** the user opens Context with the control off
- **THEN** no automated session takes part in any Context figure or tip

#### Scenario: Pages without the control
- **WHEN** the user opens Errors or Limits
- **THEN** the page shows no control to include automated sessions, and the Project page shows one

### Requirement: Filter by source
Activity's Overview, Cost, Models, Context, Errors, Limits and Live SHALL offer a source filter with the choices All, Claude Code, Codex and Grok, defaulting to All. Every figure, chart and table on the page SHALL reflect the chosen source. The choice SHALL be kept in the page URL and carried across pages with the project and time range. Activity's Judgments view SHALL offer no source filter: only Claude Code sessions are judged.

#### Scenario: Default shows every source
- **WHEN** the user opens Cost with no source in the URL, and the last 30 days hold $120 of Claude usage and $15 of Codex usage
- **THEN** Cost shows $135 for the period

#### Scenario: Narrow to Codex
- **WHEN** the user picks Codex on Activity
- **THEN** every figure, chart and table shows only Codex sessions, and the URL records `source=codex`

#### Scenario: Narrow to Grok
- **WHEN** the user picks Grok on Cost
- **THEN** every figure, chart and table shows only Grok sessions, and the URL records `source=grok`

#### Scenario: Switch pages with a source
- **WHEN** the user views Codex for the last 30 days on Activity and clicks Errors
- **THEN** the errors dashboard opens filtered to Codex and the last 30 days

#### Scenario: Unknown source in the URL
- **WHEN** the URL holds `source=gemini`
- **THEN** the page shows All and replaces the value in the URL

#### Scenario: Codex on Insights
- **WHEN** the user views Codex on Activity, whose Judgments view holds what Insights showed
- **THEN** Activity shows Overview, and its Judgments view cannot be picked and says Codex writes no facets

#### Scenario: Grok on Insights
- **WHEN** the user views Grok on Activity
- **THEN** Activity shows Overview, and its Judgments view cannot be picked and says Grok writes no facets

#### Scenario: Codex on Live
- **WHEN** the user picks Codex on Live
- **THEN** the rail and the wall show only Codex sessions

#### Scenario: Codex on Context
- **WHEN** the user picks Codex on Context
- **THEN** every Context section and tip covers Codex sessions alone

### Requirement: Keep the navigation on one row
The navigation SHALL be one row at every window width and zoom level, every entry and control in reach with no sideways scroll. As space shrinks it SHALL hide the app's wordmark, then show the palette button and the Docs link as icons, then hide the groups' visible names, then replace the tabs with the page chooser, whose list takes the Docs link. A tab SHALL NOT move into an overflow menu. A changed count or percent SHALL NOT move a tab or a control, and the Live badge SHALL take no room.

#### Scenario: Laptop window with a project filter
- **WHEN** the user views Errors with the project filter `ai-ledger` in a window 1000px wide
- **THEN** the brand, all seven tabs in their two groups, the palette button, the Docs link, the freshness control and the theme button sit on one row

#### Scenario: Phone
- **WHEN** the user views Errors on a phone 390px wide
- **THEN** the navigation is one row with the logo, the page chooser, the palette button, the freshness control and the theme button, and the Docs link is in the page chooser's list

#### Scenario: Zoomed in
- **WHEN** the user views Activity in a 1280px window at 200% browser zoom
- **THEN** the navigation is one row, and no page entry is out of reach

#### Scenario: An alert arrives
- **WHEN** a status poll brings a limits alert and a waiting session while the user views Cost in a narrow window
- **THEN** no tab or control moves: the pill changes its tone and the badge shows in the Live tab's corner

#### Scenario: The widest state on a small phone
- **WHEN** the last ingest is stale, a limits alert is present and sessions wait, on a phone 320px wide
- **THEN** the navigation is still one row with no sideways scroll, and the Docs link is in the page chooser's list

### Requirement: Choose a page from the page chooser
On narrow screens the page chooser SHALL be a button that opens a list of links to the seven pages, in the tabs' two groups, with the current page marked. The links SHALL behave as the tabs do: they keep the filters, start loading on point or focus, open in a new tab on a modified click, and move focus to the page's heading when picked. Escape and a click outside SHALL close the list, Escape returning focus to the button. The open list SHALL overlay the page, not push it down.

#### Scenario: Pick a page from the keyboard
- **WHEN** the user opens the page chooser on Activity, moves to Cost and presses Enter
- **THEN** the list closes, Cost opens, and focus is on its heading

#### Scenario: Close without choosing
- **WHEN** the user opens the page chooser and presses Escape
- **THEN** the list closes and focus is on the chooser's button

#### Scenario: Open in a new tab
- **WHEN** the user Cmd-clicks Errors in the open page chooser
- **THEN** Errors opens in a new browser tab with the same filters, and the current page stays

### Requirement: Group the navigation into Now and Review
The navigation SHALL show its page entries in two groups, in this order: Now, with Live and Limits, then Review, with Activity, Cost, Models, Context and Errors. Each group SHALL be exposed to assistive technology as a group named for it. Where the bar has room, the group's name SHALL also show before its tabs, hidden from assistive technology so it is not read twice. The page chooser's list SHALL show the same two groups with their names.

#### Scenario: Tabs on a wide window
- **WHEN** the user opens any page in a 1440px window
- **THEN** the tabs read Now: Live, Limits, then Review: Activity, Cost, Models, Context, Errors, and there is no Insights tab

#### Scenario: Screen reader
- **WHEN** a screen reader user moves through the tabs
- **THEN** Live and Limits are in a group named Now, and the five others in a group named Review

#### Scenario: Page chooser
- **WHEN** the user opens the page chooser on a phone
- **THEN** its list shows Now with Live and Limits, then Review with Activity, Cost, Models, Context and Errors

### Requirement: Link the current page's docs from the navigation
The navigation SHALL show a Docs link, after the palette button, that opens the documentation page for the current page: Live, Limits, Activity, Cost, Models, Context, Errors and Project each open their own page, and Activity's Judgments view the Judgments page; any other route opens the docs home. On a phone the link SHALL be the last row of the page chooser's list instead, never marked current. The link SHALL follow the docs link requirements.

#### Scenario: On Cost
- **WHEN** the user views Cost and activates Docs
- **THEN** `https://nwidart.github.io/ai-ledger/pages/cost/` opens in a new tab

#### Scenario: On the Judgments view
- **WHEN** the user views `/usage?view=judgments` and activates Docs
- **THEN** `https://nwidart.github.io/ai-ledger/pages/insights/` opens in a new tab

#### Scenario: The page changes
- **WHEN** the user moves from Cost to Errors
- **THEN** the Docs link points at `pages/errors/`

#### Scenario: On a phone
- **WHEN** the user views Cost on a phone, opens the page chooser and activates its last row, Docs
- **THEN** `pages/cost/` opens in a new tab and the chooser closes
