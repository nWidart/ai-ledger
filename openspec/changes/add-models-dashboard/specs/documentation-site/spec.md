## MODIFIED Requirements

### Requirement: Hold the reference and explanation pages
Pages SHALL hold, in the app's order: Live, Limits, Activity, Judgments, Cost, Models, Context, Errors, Project. Everywhere SHALL hold the command palette, the context menu, sheets, filters, keyboard and screen reader use, and data tables.

#### Scenario: One page per dashboard
- **WHEN** the reader expands Pages
- **THEN** it lists Live, Limits, Activity, Judgments, Cost, Models, Context, Errors and Project, in that order

#### Scenario: Home page
- **WHEN** the reader opens `https://nwidart.github.io/ai-ledger/`
- **THEN** the page says what AI Ledger does, shows the tour GIF, the install command, the questions each dashboard answers, the privacy model and a short FAQ, and offers three cards: Start, Improve and Look up, each linking into its section

#### Scenario: Sheets described once
- **WHEN** a page links to the session sheet
- **THEN** the link opens the Sheets page at its Session sheet heading
