## MODIFIED Requirements

### Requirement: Give data-driven tips
The page SHALL show tips from a fixed set of rules, each with a severity, a title, its evidence, its advice and the sessions that match it. The rules and their thresholds SHALL be fixed in the app. A tip SHALL be shown only when its rule fires, and the page SHALL say when none fires. The first finding SHALL show its advice and matching session count without an extra click, with a direct route to the matching sessions when any exist. Tips SHALL show under the lede as one strip of short items, at most four before "Show N more", so the tabs and the first plotted mark of Starting context are on the first screen at 1440 × 900, expanded or not.

#### Scenario: Nothing fires
- **WHEN** no rule fires on the view
- **THEN** the tips strip says that nothing stands out and lists no tip

#### Scenario: Rule fires
- **WHEN** a main-thread tool result in the view is 150,000 bytes
- **THEN** the large-results tip is listed, and opening it shows its evidence, advice and the session that holds the result

#### Scenario: Several tips
- **WHEN** all six rules fire on a 1440 × 900 window
- **THEN** four items show, "Show 2 more" reveals the rest, and the first range bar of Starting context is within the window before and after

#### Scenario: One item open
- **WHEN** the user opens the near-limit item and then the compactions item
- **THEN** the compactions item's evidence and advice show under the strip, and the near-limit item is closed

#### Scenario: The open item leaves the strip
- **WHEN** an item is open and a filter change moves it past the fourth, behind "Show N more"
- **THEN** its evidence and advice close with it

### Requirement: Group the sections in three tabs
Under the tips, the page SHALL show three tabs: Overhead and pressure (starting context, window grids, window pressure and the session map), Growth and bloat (growth, what fills context, largest tool results) and Cache health (cache use, cost by project, sessions where caching broke). At phone widths the labels SHALL shorten to Start, Growth and Cache, with the full description above the selected panel. The selected tab SHALL be kept in the URL, except the first, which is the default. The page SHALL show no section index.

#### Scenario: Open a tab from a link
- **WHEN** the user opens `/context?range=30&tab=cache`
- **THEN** Cache health is selected and shows the cache chart, the cost by project and the cache breaks drawer

#### Scenario: Choose a tab
- **WHEN** the user selects Growth and bloat
- **THEN** the URL records `tab=growth` with the filters kept, and selecting Overhead and pressure again removes `tab`

#### Scenario: A link to a section
- **WHEN** the user opens `/context#d-breaks`
- **THEN** Cache health is selected, the cache breaks drawer opens, the URL keeps `#d-breaks` so a reload opens it again, and focus does not move

#### Scenario: Only the fragment changes
- **WHEN** Growth and bloat is selected and the URL's fragment changes to `#pressure`
- **THEN** Overhead and pressure is selected and the page scrolls to window pressure

#### Scenario: Read a tab on a phone
- **WHEN** the user selects Growth on a 320 pixel screen
- **THEN** the three tabs fit together and the panel identifies Growth and bloat
