# project-page Specification

## Purpose

The Project page: one project across the dashboards, with its summary, cost, sessions, errors, context, session judgments and plan-limit share, each linked to its page, so how a project is doing can be read without visiting every page.

## Requirements

### Requirement: Show one project on a page of its own
The app SHALL show a Project page at `/project` for the project named by the shared project filter. The page SHALL have the shared time range, source and automated filters and the project picker, and every figure on it SHALL reflect them, except where a block says otherwise. Its heading SHALL be the project's name. Picking another project SHALL stay on the page and show that project.

#### Scenario: Open a project
- **WHEN** the user opens `/project?project=foo&range=7`
- **THEN** the page is headed `foo` and its figures cover `foo` over the last 7 days

#### Scenario: Pick another project
- **WHEN** the user views `foo` on the Project page and picks `bar` in the project picker
- **THEN** the page shows `bar` with the same range and source

#### Scenario: Project with no use in the view
- **WHEN** the user opens the Project page on `foo` for the last 7 days and `foo` has no request in them
- **THEN** the page keeps its heading and filters and says there is no use in this view

### Requirement: Leave the Project page when no project is named
The Project page SHALL NOT show without a project. Opening `/project` with no project, and clearing the project while on the page, SHALL open Activity with the range, source and automated filters kept, and Back SHALL NOT return to a Project page without a project.

#### Scenario: Open without a project
- **WHEN** the user opens `/project?range=7`
- **THEN** Activity opens for the last 7 days

#### Scenario: Clear the project on the page
- **WHEN** the user views `foo` on the Project page and clears the project filter
- **THEN** Activity opens with no project filter and the same range and source

### Requirement: Keep the Project page out of the tabs
The navigation SHALL have no Project tab, and SHALL mark no tab as current on the Project page. The tabs SHALL keep the project, as on every page. On narrow screens the page chooser SHALL read "Pages" on the Project page and mark no link in its list as current.

#### Scenario: Tab from the Project page
- **WHEN** the user views `foo` for the last 30 days on the Project page and clicks Cost
- **THEN** Cost opens filtered to `foo` and the last 30 days

#### Scenario: Page chooser on the Project page
- **WHEN** the user views `foo` on the Project page on a phone
- **THEN** the page chooser reads "Pages", and none of its links is marked current

### Requirement: Show the project's cost
The page SHALL show the project's change in estimated cost against the previous period, its cost per day over both periods, its models ranked by estimated cost, and its share of tokens beside its share of estimated cost for each token kind, as the Tokens and cache drawer of the Cost page shows them for the view. The all-time view SHALL show the estimated cost and no change. The block SHALL link to Cost filtered to the project.

#### Scenario: Change against the previous period
- **WHEN** `foo` cost $8 in the previous 30 days and $12 in the last 30 days
- **THEN** the block shows $8, $12 and a change of +$4

#### Scenario: All time
- **WHEN** the range is all time
- **THEN** the block shows the estimated cost, the models and the token share chart, and no change

#### Scenario: Tokens beside dollars
- **WHEN** cache reads are 66% of `foo`'s tokens and 5% of its estimated cost
- **THEN** the block's chart shows 66% of tokens beside 5% of estimated cost for Cache read

### Requirement: List the project's most expensive sessions
The page SHALL list the project's eight most expensive sessions in the view with their title, start, branch, active time and estimated cost. Selecting one SHALL open its session sheet over the page. The block SHALL link to Activity filtered to the project.

#### Scenario: Open a session
- **WHEN** the user selects a session in the list
- **THEN** its session sheet opens over the Project page and the URL names the session

### Requirement: Show the project's sessions by cost and tool calls
The page SHALL show a block "Sessions by cost and tool calls": one dot per session of the project in the view with a known cost, its estimated cost across and its tool calls up, both on log scales. The range, source and automated filters SHALL apply to it, as to every usage block. The block SHALL link to Activity filtered to the project. Its tick labels and axis names SHALL lie inside the block, none over another, however many digits the labels have.

#### Scenario: A project's sessions
- **WHEN** the user views `foo` for the last 30 days and `foo` has 93 sessions with a known cost
- **THEN** the block shows 93 dots, each at its session's estimated cost and tool calls

#### Scenario: Sessions from three agents
- **WHEN** the view holds Claude Code, Codex and Grok sessions of `foo`
- **THEN** each of them is a dot at its own cost and tool calls

#### Scenario: A source filter
- **WHEN** the user picks Codex in the source filter
- **THEN** the block shows Codex sessions only

#### Scenario: Wide labels
- **WHEN** one session of the view made 120,000 tool calls and another cost $1,500
- **THEN** the margins widen so that every tick label and both axis names lie inside the block, apart

### Requirement: Mark the sessions that made a commit
On the session plot, a dot SHALL be filled when the session made a commit and hollow when it made none, so that a commit is told by shape and not by color alone.

#### Scenario: A commit
- **WHEN** a session made two commits and another made none
- **THEN** the first is a filled dot and the second a hollow one

### Requirement: Split the session plot at the medians
With three dots or more, two dashed lines SHALL cross the session plot at the median cost and the median tool calls of the sessions shown. A session above the median cost SHALL count as costly and one at or below it as cheap; one above the median of tool calls as much done and one at or below it as little done.

#### Scenario: Four quadrants
- **WHEN** the shown sessions' median cost is $1.42 and their median tool calls 23
- **THEN** a session at $4.20 and 12 tool calls counts as costly with little done

#### Scenario: A session on a line
- **WHEN** a session's cost is the median cost
- **THEN** it counts as cheap

### Requirement: Name the session plot's quadrants
The four quadrants SHALL be named "Cheap, much done" (top left), "Costly, much done" (top right), "Cheap, little done" (bottom left) and "Costly, little done" (bottom right). A list under the plot SHALL give each name with its count. A name SHALL be drawn in its quadrant's corner only when the quadrant has room for it both across and up.

#### Scenario: Counts
- **WHEN** 8 of the shown sessions are costly with little done
- **THEN** the list under the plot reads "Costly, little done" with 8

#### Scenario: A name with no room
- **WHEN** a quadrant is too narrow for its name at the text size in use
- **THEN** its name is not drawn on the plot, and the list under the plot still names it with its count

#### Scenario: A median on the plot's edge
- **WHEN** three sessions cost $1, $2 and $3 and made no tool call, so the median of tool calls lies on the plot's bottom edge
- **THEN** only the two upper names are drawn, and the list under the plot names all four

### Requirement: Show few sessions without a split
With one or two dots, the block SHALL draw them with no median lines, no quadrant names and no quadrant list, and SHALL say that the sessions are too few to split at a median. With sessions but none of known cost, it SHALL say that none can be placed and draw no plot.

#### Scenario: Two sessions
- **WHEN** the view holds two sessions of `foo` with a known cost
- **THEN** the block shows two dots and says "2 sessions: too few to split at a median."

#### Scenario: No known cost
- **WHEN** every session of the view is on unpriced models
- **THEN** the block says no session in this view has a known cost, and shows no plot

### Requirement: Say which sessions the session plot leaves out
When the view holds more sessions than the usage payload lists, the block SHALL say that it shows the newest, and, with a split, that the medians are theirs; with no dot, that none of the newest has a known cost. Under a plot it SHALL count the sessions it leaves out for an unknown cost. A session below $0 SHALL have no dot either, and the same line SHALL count it. A session with a cost and some unpriced requests SHALL be a dot at its known cost, read as "at least" that cost.

#### Scenario: More than 300 sessions
- **WHEN** the view holds 412 sessions of `foo`
- **THEN** the block says it shows the newest 300 of 412 sessions in this view, with their medians

#### Scenario: A cut view with nothing plottable
- **WHEN** the view holds 412 sessions of `foo` and none of the newest 300 has a known cost
- **THEN** the block says it shows the newest 300 of 412 sessions, with no word of medians, and that no session in the newest 300 has a known cost

#### Scenario: Unknown costs
- **WHEN** two sessions of the view are on unpriced models alone
- **THEN** the block says two sessions with no known cost are left out

#### Scenario: A cost below $0
- **WHEN** a custom price list gives one session of the view a cost below $0
- **THEN** that session has no dot, and the block says one session with a negative cost is left out

### Requirement: Show a zero on the session plot's log axes
A session at $0, or with no tool call, SHALL be drawn in a lane at the start of that axis, labelled "$0" on the cost axis and "0" on the tool-call axis. The lane SHALL lie under the power of ten at or below the axis's lowest value and span at most one decade. The lane SHALL be drawn only when a shown session needs it; an axis with no positive value SHALL take a fallback decade with a lane.

#### Scenario: No tool call
- **WHEN** a session of the view made no tool call
- **THEN** its dot sits in the lane at the bottom of the plot, labelled 0, and its reading says "no tool call"

#### Scenario: A session at no cost
- **WHEN** a session of the view has an estimated cost of 0
- **THEN** its dot sits in the lane at the left of the plot, labelled "$0", and its reading says "$0"

#### Scenario: No session at zero
- **WHEN** every shown session has a cost above $0 and at least one tool call
- **THEN** neither axis has a lane

### Requirement: Read the session plot from the cheapest session to the costliest
The session plot SHALL be read by keyboard from the cheapest session to the costliest, a tie fewest tool calls first: Right and Left to the next and previous dot, Home and End to the ends; Up and Down SHALL scroll the page. The pointer SHALL read the nearest dot within 12px. A reading SHALL say the session's name (its title, or its short id without one), start, estimated cost, tool calls, commits and, with three dots or more, its quadrant. Its tooltip SHALL count the other sessions within 4px.

#### Scenario: First key
- **WHEN** the user focuses the session plot and presses Right, in an en-US browser
- **THEN** the cheapest session is read, for example "Fix the flaky invoice export test, started Nov 2, 09:05 AM: $0.85, 41 tool calls, 2 commits. Cheap, much done."

#### Scenario: Sessions in one place
- **WHEN** three sessions sit within 4px of each other and the pointer reads one of them
- **THEN** its tooltip says "and 2 more sessions here", and the arrow keys read each of the three in turn

### Requirement: Write a session's cost on the session plot
A session's cost SHALL read as the app writes a cost, with "$0" for a true zero. A positive cost that rounds to $0.00 SHALL read "under $0.01" in the sentence and "<$0.01" in the tooltip and the table; with unpriced requests it SHALL read "more than $0". A cost tick under a millionth of a dollar, or from a quadrillion, SHALL read in powers of ten.

#### Scenario: A cost under a cent
- **WHEN** the session read cost $0.003 and all its requests are priced
- **THEN** its sentence says "under $0.01" and its tooltip "<$0.01"

#### Scenario: A cost too small to write in decimals
- **WHEN** a custom price list gives a session a cost of about $1e-126
- **THEN** its dot and the cost axis are drawn, the axis's lowest tick reads "$1e-126", and its tooltip says "<$0.01"

### Requirement: Open a session from the session plot
Enter on the dot read, or a click on a dot, SHALL open the session's sheet over the page, as a row of the Sessions block does. When the sheet closes and the focus is back on the plot, Right and Left SHALL go on from that dot. The plot's data table, "Sessions on the plot", SHALL list every dot with the same figures and quadrant, and a row SHALL open its session's sheet.

#### Scenario: Open a session
- **WHEN** the user reads a dot and presses Enter
- **THEN** its session sheet opens over the Project page and the URL names the session

#### Scenario: The data table
- **WHEN** the user opens the plot's data table and selects a row
- **THEN** that session's sheet opens over the Project page

### Requirement: Show the project's errors
The page SHALL show the project's failed tool calls and error rate, and its five most frequent error types with their count, rate and change against the previous period, each equal to the figure the Errors page shows by default for the project, range and source. A type SHALL link to Errors on that type, and the block SHALL link to Errors filtered to the project. The block SHALL say that it counts automated sessions when the page leaves them out.

#### Scenario: Top types
- **WHEN** `foo` has 40 failed calls in the last 30 days, 25 of them of the type "File not found"
- **THEN** the block lists "File not found" first with 25

#### Scenario: Follow a type
- **WHEN** the user follows the type "File not found" on the Project page of `foo` over the last 30 days
- **THEN** Errors opens on that type, filtered to `foo` and the last 30 days

#### Scenario: No errors
- **WHEN** `foo` has no failed call in the view
- **THEN** the block says there are no errors in this view and lists no type

### Requirement: Show the project's context use
The page SHALL show the project's median starting context and its share of the window, the tokens added per prompt, the turns to the first compaction and the sessions that came near the context limit, each equal to the figure Context and Activity show for the project. A figure the store cannot give SHALL read as not available. The block SHALL link to Context filtered to the project.

#### Scenario: Starting context
- **WHEN** Context shows a median starting context of 24,000 tokens for `foo` over the last 30 days
- **THEN** the Project page of `foo` over the last 30 days shows 24,000 tokens

### Requirement: Draw a typical session's window as a grid
The Context block SHALL open with a grid of 200 cells, ten rows of twenty, in the style of Claude Code's `/context`, each cell half a percent of the context window. It SHALL fill cells for the median starting context's share, then for the median peak's share less the starting share, and leave the rest free; a peak over the window SHALL fill the grid. When the start's or the peak's window share is not known, the block SHALL show no grid.

#### Scenario: Grid of a typical session
- **WHEN** the sessions of `foo` start with a median 12% of a 200k window and peak at a median 40%
- **THEN** the grid fills 24 cells as starting context, 56 cells as added by the peak, and leaves 120 cells free

#### Scenario: Unknown window
- **WHEN** no session of `foo` in the view has a known context window
- **THEN** the Context block shows its figures and no grid

### Requirement: Explain the context grid in a legend
Beside the grid a legend SHALL give each part's tokens and share of the window, and a heading SHALL name the most common window and the number of sessions measured. Without a context snapshot of the project, the legend SHALL say that the starting context holds the system prompt, tools, memory and first prompt together, since the transcripts do not split it.

#### Scenario: Legend of the parts
- **WHEN** the sessions of `foo` start with a median 24,000 tokens, 12% of a 200k window
- **THEN** the legend reads "Starting context 24k tokens (12%)" under the heading "Typical session · 200k window"

### Requirement: Show the project's session judgments
The page SHALL show how many of the project's Claude Code sessions `/insights` analysed, out of how many, their outcomes and the three most reported kinds of friction, marked as a model's judgment. With no analysed session the block SHALL say so in one line. It SHALL link to the Judgments view filtered to the project, as "Open in Judgments"; with the source on one other than Claude Code alone, it SHALL say why there are no judgments in the link's place, as Activity's view switch does.

#### Scenario: Analysed sessions
- **WHEN** 6 of the 10 Claude Code sessions of `foo` in the view are analysed
- **THEN** the block reads 6 of 10 analysed and shows their outcomes

#### Scenario: Nothing analysed
- **WHEN** no session of `foo` in the view is analysed
- **THEN** the block says no session is analysed and shows no outcome chart

#### Scenario: Open in Judgments
- **WHEN** the user views `foo` for the last 7 days and selects the block's link
- **THEN** Activity's Judgments view opens at `/usage?project=foo&range=7&view=judgments`

#### Scenario: Codex only
- **WHEN** the user views `foo` with the source filter on Codex
- **THEN** the block has no "Open in Judgments" link, and says that Codex writes no facets

#### Scenario: Grok only
- **WHEN** the user views `foo` with the source filter on Grok
- **THEN** the block has no "Open in Judgments" link, and says that Grok writes no facets

### Requirement: Show the project's part of the plan limits
For each open limit window that lists the project among what used it, the page SHALL show the project's share of the window's counted use and its points when the window is calibrated. For each limit with a figure for the project, it SHALL show the project's commits per percentage point. The block SHALL link to Limits. When no window lists the project and no limit has a figure for it, the block SHALL be left out.

#### Scenario: Project in an open window
- **WHEN** the weekly window lists `foo` with 54% of its counted use
- **THEN** the block shows the weekly window with 54%

#### Scenario: Nothing to show
- **WHEN** no open window lists `foo` and no limit has commits per point for it
- **THEN** the page has no Limits block

### Requirement: Load each block on its own
The page SHALL show its heading, filters and every block without waiting for any request. Each block SHALL show its own state: a loading line while its data is on the way, its figures once they arrive, an empty state when it has nothing to show, and an error with Retry when its request fails. A failed or slow request SHALL change only the blocks that read it. The Plan limits block SHALL stay out until it has something to show, and show its error when its request fails.

#### Scenario: One block fails
- **WHEN** the insights request fails and the others succeed
- **THEN** the Session judgments block shows an error with Retry and every other block shows its figures

#### Scenario: Usage fails
- **WHEN** the usage request fails and the others succeed
- **THEN** Activity, Cost, Sessions and the session plot show errors with Retry, and Errors, Context and Plan limits show their figures

#### Scenario: Slow block
- **WHEN** the errors request has not answered
- **THEN** the Errors block says it is loading and the other blocks show their figures

#### Scenario: Empty block
- **WHEN** `foo` has no failed call in the view
- **THEN** the Errors block says there are no errors in this view

### Requirement: Say when the view has no use
The page SHALL say there is no use in the view only when the usage request has answered with no request for the project. That message SHALL sit above the blocks and SHALL NOT hide them: Activity, Cost, Sessions and the session plot SHALL say they have no request in the view, and every other block SHALL show its own figures, empty state or error. With a snapshot, the Context block SHALL still show what it measured and offer Measure now, even with no grid to draw.

#### Scenario: Snapshot without a grid
- **WHEN** `foo` has a context snapshot and no session in the view, so the start's share of the window is unknown
- **THEN** the Context block shows no grid, and shows when the snapshot was measured, its categories' tokens and the list of what loads before the first prompt, with Measure now

#### Scenario: No use with a snapshot
- **WHEN** the usage request answers with no request for `foo` and `foo` has a context snapshot
- **THEN** the page says there is no use of `foo` in the view, Activity, Cost, Sessions and the session plot say they have no request, and the Context block shows the snapshot and offers Measure now

#### Scenario: No use with a failed request
- **WHEN** the usage request answers with no request for `foo` and the errors request fails
- **THEN** the page says there is no use of `foo` in the view, and the Errors block shows its error with Retry

### Requirement: Mark each block busy on its own
The per-block states SHALL take the place of the app's page placeholder for data: once the page's code has loaded, the page SHALL NOT show the gray placeholder blocks while its data loads, and its content area SHALL NOT be `aria-busy`. Instead each block SHALL be `aria-busy` while a request it reads is under way. A block's loading line SHALL NOT be a live region.

#### Scenario: Slow usage request
- **WHEN** the usage request has not answered and the others have
- **THEN** Activity, Cost, Sessions, the session plot and Context are `aria-busy`, Errors and Session judgments are not, the page's content area is not, and no loading line is announced

### Requirement: Keep and refresh each block's figures on its own
A block that shows figures SHALL keep them while its request refreshes and while a range, source or automated-filter change loads. A request a block reads, its own or one it reads a line from, that takes over 150 ms SHALL dim that block only. Picking another project SHALL drop the figures, so no block shows one project's figures under another's name. After Refresh, a filter change or a failed request, only blocks whose data changed SHALL fade in.

#### Scenario: Slow refresh
- **WHEN** the usage request refreshes and takes over 150 ms
- **THEN** Activity, Cost, Sessions, the session plot and Context keep their figures dimmed until it answers, and the other blocks are not dimmed

#### Scenario: Range change
- **WHEN** the user changes the range from 30 to 7 days and the usage request for 7 days takes over 150 ms
- **THEN** the blocks that read usage keep their 30-day figures, dimmed, and no loading line replaces them

#### Scenario: Another project
- **WHEN** the user picks `bar` on the Project page of `foo` and `bar`'s usage request has not answered
- **THEN** the blocks that read usage say they are loading and show none of `foo`'s figures

#### Scenario: Refresh changes one payload
- **WHEN** a Refresh brings new usage figures and the same errors and insights
- **THEN** Activity, Cost, Sessions and the session plot fade in, and Errors and Session judgments do not

### Requirement: Say how the Live request stands in Activity
While the Live request is on the way, the Activity block SHALL say it is checking for active sessions, in a line that is not a live region. When the Live request fails, the block SHALL say the sessions active now could not load, with a Retry control, and keep its figures. Neither state SHALL read as no active session. Retry SHALL leave focus on the line while the request runs.

#### Scenario: Live pending
- **WHEN** the usage request has answered and the Live request has not
- **THEN** the Activity block shows its figures and says it is checking for active sessions

#### Scenario: Live fails
- **WHEN** the live request fails and the usage request succeeds
- **THEN** the Activity block shows its figures and says the sessions active now could not load, with Retry

### Requirement: Host the sheets on the Project page
The Project page SHALL host the session sheet and the tool, MCP server and skill sheets, kept in the URL as on Activity.

#### Scenario: Reload with a session open
- **WHEN** the user reloads `/project?project=foo&session=abc`
- **THEN** the Project page of `foo` shows with that session's sheet open

### Requirement: Split the starting context by a context snapshot
When the project has a context snapshot, the grid SHALL split the starting cells in proportion to the snapshot's categories loaded before the first prompt, with the rest of the median start as "First prompt and other". The legend SHALL give each category's tokens, the snapshot's date and model, and the deferred tools' total without cells. When the categories exceed the median start, the cells SHALL be split among the categories alone and the legend SHALL say so.

#### Scenario: Split by a snapshot
- **WHEN** `foo` has a median start of 40,000 tokens and a snapshot with 4,000 tokens of system prompt, 12,000 of system tools and 4,000 of skills
- **THEN** the starting cells are split 10% system prompt, 30% system tools, 10% skills and 50% first prompt and other, and the legend gives the snapshot's date

#### Scenario: Snapshot larger than the median start
- **WHEN** `foo`'s snapshot categories total 50,000 tokens and its median start is 40,000
- **THEN** the starting cells are split among the categories alone and the legend says the snapshot is larger than the median start

### Requirement: List what loads before the first prompt
With a context snapshot, the Context block SHALL offer a disclosure "What loads before your first prompt", closed on load, whose summary gives the total tokens of the snapshot's categories loaded before the first prompt; with no category above 0 the summary SHALL give no total. Open, it SHALL say when and with which model the snapshot was measured, and SHALL rank those categories by tokens, each with its tokens, its share of that total and a bar on one scale for the whole list.

#### Scenario: Ranked categories
- **WHEN** `foo`'s snapshot loads 12,790 tokens of system tools, 9,357 of skills and 4,107 of system prompt among 28,413 tokens before the first prompt, and the user opens the list
- **THEN** System tools comes first with 12.8k tokens and 45%, then Skills with 9.4k tokens and 33%, then System prompt

#### Scenario: Closed on load
- **WHEN** the user opens the Project page of `foo`, which has a snapshot
- **THEN** the list is closed and its summary reads "What loads before your first prompt · 28.4k tokens"

#### Scenario: Nothing counted before the first prompt
- **WHEN** the snapshot lists one custom agent and has no category above 0
- **THEN** the summary reads "What loads before your first prompt" with no total, and the list says "No category of this snapshot loads tokens before the first prompt."

### Requirement: Close the overhead list for another project
Selecting another project SHALL draw that project's overhead list closed, even when its Context comes from what the page already fetched.

#### Scenario: Another project on the Project page
- **WHEN** the user opened `bar`'s list, then goes back to the Project page of `foo`, whose Context the page already fetched
- **THEN** `foo`'s list is closed

### Requirement: Write the overhead shares at either end
In the overhead list, a share above 0 that would round to 0% SHALL read as under 0.1%, and a share under 1 that would round to 100% SHALL read as over 99%.

#### Scenario: A share near none or all
- **WHEN** the snapshot loads 2,000,000 tokens of system tools and 1 token of system prompt
- **THEN** System tools reads "2.0M tokens, >99%" and System prompt "1 token, <0.1%"

### Requirement: Keep the overhead list open for a new snapshot
A new snapshot of the same project SHALL keep the overhead list open, and SHALL close what was opened in it: each server's tools and each list shown in full. A snapshot SHALL be told from another by its own id, not by its session and time.

#### Scenario: A new snapshot of the same project
- **WHEN** the list and the tools of a server are open, and a newer snapshot of the same project arrives
- **THEN** the list stays open, the server's tools are closed, and the list says when the newer snapshot was measured

#### Scenario: A replacement snapshot with the same time
- **WHEN** the list and the tools of a server are open, and another snapshot of the same session with the same time replaces it
- **THEN** the list stays open and the server's tools are closed

### Requirement: Say when the overhead snapshot predates the view
When the snapshot was taken before the view's first day, the overhead list SHALL say so and that the configuration may have changed since. For a view of all time it SHALL say nothing of the kind.

#### Scenario: An old snapshot
- **WHEN** the view covers the last 7 days and `foo`'s latest snapshot is a month old
- **THEN** the list says "That was before this view's first day: the configuration may have changed since."

#### Scenario: A view of all time
- **WHEN** the view covers all time and `foo`'s latest snapshot is a month old
- **THEN** the list says nothing of the snapshot's age

### Requirement: Rank the overhead items under their category
Under each category with items, the list SHALL rank its items by tokens: MCP servers, each with its tools' tokens summed and its tools listed under it, memory files by file name with their type and folder, custom agents, and skills. An item with no name SHALL read "Unnamed tool", "Unnamed file", "Unnamed agent" or "Unnamed skill".

#### Scenario: Two files of one name
- **WHEN** the snapshot lists `CLAUDE.md` in `/w/foo` and in `/w/foo/api`
- **THEN** the list shows two `CLAUDE.md` rows, each with its own folder as text in the row

#### Scenario: An item with no name
- **WHEN** a skill of the snapshot has no name
- **THEN** it is listed as "Unnamed skill" with its tokens and opens nothing

### Requirement: Count the overhead items of a category
A category whose items fit in it SHALL say how many items it holds and, with two or more, their median tokens, as "214 skills, median 40 tokens"; MCP tools SHALL count the servers and the tools, with the servers' median for two or more servers, as "2 servers, 5 tools, median 410 tokens a server". Such a category SHALL add how many of its tokens no item lists, as "230 tokens not listed by item", when some are not.

#### Scenario: Tokens no item lists
- **WHEN** the Custom agents category loads 1,000 tokens and its two agents hold 500 and 270
- **THEN** its row says "2 agents, median 385 tokens; 230 tokens not listed by item"

### Requirement: Fold a long overhead list
A list of more than six rows, a category's items or a server's tools, SHALL show five, then one row with the count and tokens of the rest, as "209 more, 8.4k tokens", and a button "Show all N" that shows them all and then reads "Show fewer".

#### Scenario: Many small skills
- **WHEN** the snapshot lists 214 skills with a median of 40 tokens
- **THEN** the Skills row says "214 skills, median 40 tokens", five skills are listed, and a row reads "209 more" with their tokens and "Show all 214"

#### Scenario: Six rows
- **WHEN** the snapshot lists six custom agents
- **THEN** all six are listed and no row offers to show more

#### Scenario: Show all
- **WHEN** the user selects "Show all 214"
- **THEN** every skill is listed, the button reads "Show fewer" and keeps the focus

### Requirement: Tell apart MCP servers of one name
Two MCP servers of the overhead list that read alike SHALL each add the key their calls are stored under, as "github (plugin_gh_github)", and each name SHALL open the tool sheet of its own key.

#### Scenario: Two servers of one name
- **WHEN** the snapshot lists a plugin's server `github`, its calls stored under `plugin_gh_github`, and a user's server `github`
- **THEN** the rows read "github (plugin_gh_github)" and "github (github)", and each name opens the tool sheet of its own key

### Requirement: Say how often each MCP server and skill was called
Each MCP server row with a key and each skill row with a name SHALL say how many times Claude Code called it in the view: the view's range and automated filter applied, Claude Code's subagents' calls counted, and calls by other agents not counted. The row's name SHALL open that server's or skill's tool sheet, by the key its calls are stored under. Categories, tools, memory files, custom agents, unnamed items and the Unknown server SHALL open nothing.

#### Scenario: A called server
- **WHEN** Claude Code called the server `github` 12 times in the view, 3 of them from subagents
- **THEN** the `github` row says "called 12 times by Claude Code in this view"

#### Scenario: A skill called once
- **WHEN** Claude Code called the skill `review` once in the view
- **THEN** the `review` row says "called once by Claude Code in this view"

#### Scenario: Another agent's calls
- **WHEN** the view holds all sources and only Codex called the server `linear`
- **THEN** the `linear` row says "not called by Claude Code in this view"

#### Scenario: Open a server
- **WHEN** the user presses Enter on the name of the `github` row
- **THEN** the tool sheet of the MCP server `github` opens over the page

### Requirement: List MCP tools of no server under Unknown server
MCP tools whose server the snapshot does not name SHALL be listed under one row, "Unknown server", which SHALL say that its calls cannot be counted and SHALL open nothing.

#### Scenario: A tool with no server
- **WHEN** the snapshot lists an MCP tool with no server name and a name with no `mcp__<server>__` prefix
- **THEN** it is listed under "Unknown server", whose row says "The snapshot names no server, so its calls cannot be counted." and has no button

### Requirement: Show overhead items that do not fit their category
When the items listed for a category hold more tokens than the category loads, their rows SHALL show their tokens with no bar, and the category SHALL say that some of them are not loaded before the first prompt and that the snapshot does not say which. Items of a kind whose category is missing or at 0 SHALL be listed after the ranked categories under the kind's name, with no bar and no share.

#### Scenario: MCP tools listed beyond what loads
- **WHEN** the snapshot's MCP tools category loads 619 tokens and the three tools listed hold 805
- **THEN** the server row has no bar, and the MCP tools row says "The 3 tools listed hold 805 tokens, more than the 619 this category loads: some are not loaded before the first prompt, and the snapshot does not say which."

#### Scenario: No category for the items
- **WHEN** the snapshot lists MCP tools and has no MCP tools category above 0
- **THEN** the tools' servers are listed under "MCP tools" after the ranked categories, with no bar, and the row says none of them is counted before the first prompt

### Requirement: Fit the overhead list on any screen
The overhead list SHALL not scroll the page sideways at any width or text size. In a narrow box the bar SHALL move under the row's name. Every bar's track SHALL have one width at every level of the list, in either layout, so equal tokens draw bars of equal length. A bar SHALL be at least 1px for an item above 0 tokens. Under forced colors a bar SHALL be told by its length and a border, not by a hue. Nothing in the list SHALL animate, and nothing in it SHALL be reachable only by hovering.

#### Scenario: A phone at large text
- **WHEN** the user opens the list on a 375px screen with 32px text
- **THEN** each bar sits under its row's name and the page does not scroll sideways

#### Scenario: Equal tokens, equal bars
- **WHEN** a memory file holds as many tokens as the System prompt category, the list is open in a 343px box, and a server's tools are open
- **THEN** the category's, the file's and each tool's tracks are one width, and the category's and the file's bars are one length

#### Scenario: A tiny item
- **WHEN** a 40-token skill is listed beside a 12,790-token category
- **THEN** its bar is 1px wide and its row says 40 tokens

#### Scenario: Forced colors
- **WHEN** forced colors are on
- **THEN** each bar, a category's or an item's, is drawn in the system text color inside a bordered track

#### Scenario: A memory file on a phone
- **WHEN** the user opens the list on a 375px screen and the snapshot lists a memory file
- **THEN** the file's folder is text in its row, seen without hovering, and the page does not scroll sideways

### Requirement: Measure a project's context overhead
The Context block SHALL offer Measure now when the view has Claude Code sessions or the project already has a context snapshot. Measure now SHALL run `claude -p "/context"` in the folder of the project's latest Claude Code session that still exists, with the project's most used model, then ingest, and the block SHALL show the new snapshot.

#### Scenario: Measure a project
- **WHEN** the user chooses Measure now on the Project page of `foo`
- **THEN** `claude -p "/context"` runs in `foo`'s latest folder, and the grid splits the starting context by the new snapshot

#### Scenario: Snapshot without sessions in the view
- **WHEN** the Project page of `foo` has a context snapshot and the view holds no Claude Code session of `foo`
- **THEN** the Context block still offers Measure now

### Requirement: Choose the measured folder and model in the app
A request to measure SHALL name only the project, which SHALL be one the store knows. The app SHALL choose the folder and the model from the store and SHALL ignore any other value in the request. One run SHALL go at a time.

#### Scenario: Request names a folder
- **WHEN** a request to measure carries a folder or a model
- **THEN** the app ignores them and uses the folder and model it chose from the store

#### Scenario: Second request while one runs
- **WHEN** a measure request arrives while another run is going
- **THEN** the app refuses it and the first run continues

### Requirement: Say what measuring does and when it fails
Before the run the block SHALL say that Measure now starts the project's MCP servers and hooks like a new session and calls no model. When Claude Code is not found, the run fails or times out, or no folder of the project exists, the block SHALL say so and keep its figures.

#### Scenario: Claude Code not installed
- **WHEN** `claude` is not on the app's `PATH` and the user chooses Measure now
- **THEN** the block says Claude Code was not found and its figures stay

### Requirement: Reach the Project page from the project sheet and the filter row
“Open project page” SHALL close the project sheet and open its project with current filters. Except on the Project page, each project picker with a selection SHALL have an adjacent “Project overview” link to that page preserving the view, including on narrow screens. Its accessible name SHALL be “Project overview for <project>”. The visible label MAY shorten to “Overview” in tight spaces. Project names in tables SHALL still open the sheet.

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

### Requirement: Clear the project from the filter row
With a project filter set, the filter row SHALL show a button next to the project picker, named "Clear project filter", that removes the project filter and keeps focus on the project picker. On the Project page it SHALL follow the rule for clearing the project there.

#### Scenario: Clear on Errors
- **WHEN** the user views `foo` on Errors for the last 7 days and activates "Clear project filter"
- **THEN** Errors shows every project for the last 7 days, and focus is on the project picker

#### Scenario: Clear on the Project page
- **WHEN** the user views `foo` on the Project page and activates "Clear project filter"
- **THEN** Activity opens with no project filter and the same range and source

### Requirement: Lay out the blocks in two columns
On wide screens the Project page SHALL show its blocks in two columns: Activity, Cost and Context on the left, and Errors, Plan limits, Sessions, Sessions by cost and tool calls, and Session judgments on the right, each in that order. On narrow screens it SHALL show them in one column in the same order, left column first. The heading SHALL span the page above the columns, under the scope bar. A block SHALL NOT repeat the project sheet's summary figures, except the Cost block's estimated cost.

#### Scenario: Wide screen
- **WHEN** the user opens the Project page on a screen wider than 60em
- **THEN** Activity, Cost and Context are in the left column and Errors, Plan limits, Sessions, Sessions by cost and tool calls, and Session judgments in the right

#### Scenario: Narrow screen
- **WHEN** the user opens the Project page on a phone
- **THEN** the blocks stack in one column, Activity first and Session judgments last

### Requirement: Show the project's activity
Activity SHALL lead the left column with prompts, commits and active days, followed by requests (including main-thread count), median session, estimated cost per prompt, turns per prompt and interrupted prompts. Each SHALL match Activity for this view or show as unavailable. The block SHALL link to Activity for this project. If sessions are active now it SHALL give their count and link to Live for this project.

#### Scenario: Figures of the view
- **WHEN** `foo` has 120 prompts and 9 commits over the last 30 days
- **THEN** the Activity block shows 120 prompts and 9 commits

#### Scenario: Sessions active now
- **WHEN** two sessions of `foo` are active
- **THEN** the Activity block reads "2 sessions active now" and the link opens Live showing only `foo`

### Requirement: Explain an error type's change in a toggletip
The Errors block SHALL explain a type's change in a toggletip on its Change cell, as Errors' type table does, and SHALL NOT use a hover title for it. A change with nothing to explain SHALL show as plain text.

#### Scenario: Read a change
- **WHEN** the user activates the change of the first type in the Errors block
- **THEN** a toggletip says what the change compares, and the cell has no hover title

### Requirement: Ask for no judgments on Codex alone
With the source on one other than Claude Code alone, such as Codex or Grok, the page SHALL NOT request session judgments, and the Session judgments block SHALL show no figures, none kept from another source, and no loading line; it SHALL say why in the link's place.

#### Scenario: Switch to Codex
- **WHEN** the user views `foo` with every source and then picks Codex
- **THEN** no judgments request names Codex, and the block shows only that Codex writes no facets

#### Scenario: Switch to Grok
- **WHEN** the user views `foo` with every source and then picks Grok
- **THEN** no judgments request names Grok, and the block shows only that Grok writes no facets

### Requirement: Fill the project picker from any answered payload
The scope bar's project picker SHALL list the projects of the first payload that answered, in order Activity's, Context's, Plan limits', then the judgments', so one failed request does not empty it.

#### Scenario: Usage fails
- **WHEN** the usage request fails and the Context request answers with projects `foo` and `bar`
- **THEN** the project picker lists `foo` and `bar`

### Requirement: Explain the project comparison

When the current project has activity and a comparable preceding period, the header SHALL summarize the change in commits and offer the figures for both periods, including prompts and sessions. The comparison SHALL follow the selected scope, stay neutral about whether more commits are better and disappear when there is no comparison.

#### Scenario: Compare a project
- **WHEN** the current view has 23 commits and the previous one had 19
- **THEN** the header reports 4 more commits and the reader can inspect both counts

#### Scenario: All time
- **WHEN** the user switches to all time
- **THEN** no previous period comparison appears

### Requirement: Copy project fixes from the Errors block
The Project page's Errors block SHALL offer the same previewable agent prompt as Where to start for that project, range and source with the default Errors filters. It SHALL count and include all open rules before the top-five cutoff and omit the action when none qualify.

#### Scenario: A less frequent type has a rule
- **WHEN** the sixth most common type has an open rule and the top five do not
- **THEN** the block offers a prompt with the sixth type's rule

#### Scenario: The browser still holds a fix marker
- **WHEN** a user opens Project before Errors has imported two valid browser markers and the store has undone one of them
- **THEN** the project prompt includes the undone type, omits the undecided type with a browser marker and leaves both markers for Errors to import

#### Scenario: Another browser changed a marker
- **WHEN** a user returns to Project or Errors with cached error data after another browser removed a marker
- **THEN** the page refreshes the marks before offering the grouped prompt and includes the reopened rule without reloading the error history

### Requirement: Verify project fixes
The Project page SHALL include the same per-rule links to the Errors dashboard as the equivalent grouped prompt on Errors.

#### Scenario: A rule below the visible list
- **WHEN** the user copies a project prompt containing a type outside the top five
- **THEN** its links open the matching failures on Errors, even when copied from Project

### Requirement: Leave expected results out of the project's errors
The project's errors block SHALL leave noise and muted types out, as Errors does by default, and SHALL say so.

#### Scenario: Failing tests
- **WHEN** `foo` has 40 failed calls in the view, 25 of them of the type "Tests / build / lint failed"
- **THEN** the block counts 15 failed calls, does not list that type and says that expected results are left out
