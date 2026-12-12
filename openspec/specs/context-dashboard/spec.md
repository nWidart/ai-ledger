# context-dashboard Specification

## Purpose
The Context page: how much of the model's context window each project's sessions start with, how fast it grows, what fills it, what that costs, and what to do about it, for Claude Code, Codex and Grok sessions alike.

## Requirements

### Requirement: Filter the Context page by view
The Context page SHALL offer the shared filters (project, time range, source, include automated) and every figure, chart, table and tip on the page SHALL reflect them. A session is in the view when it has a request in the range, as Activity counts; its own figures (starting context, growth, compactions) SHALL be taken over the whole session. The filters SHALL be kept in the page URL and carried across pages.

#### Scenario: Narrow to one project
- **WHEN** the user selects project `foo` and the last 30 days on Context
- **THEN** every section and tip covers only `foo` sessions with a request in those 30 days

#### Scenario: Codex only
- **WHEN** the user picks Codex
- **THEN** every section shows Codex sessions alone and the URL records `source=codex`

### Requirement: Measure starting context from tokens
A session's starting context SHALL be the prompt tokens (input, cache read and both cache writes) of its first turn: its earliest main-thread request with at least 2,000 prompt tokens. A smaller main-thread request is a side request and SHALL NOT count as a turn. The page SHALL NOT read `CLAUDE.md`, `AGENTS.md`, `.mcp.json` or any other file to measure it.

#### Scenario: First request is a side request
- **WHEN** a session's main-thread requests are, in order, 300 prompt tokens, then 24,000, then 31,000
- **THEN** its starting context is 24,000 tokens and its first turn is the 24,000-token request

#### Scenario: Subagent requests
- **WHEN** a session's earliest request is a subagent's
- **THEN** that request is not the session's first turn

### Requirement: Show starting context per project
The page SHALL show, for the view and for each project in it, the median, the 10th percentile and the 90th percentile of starting context over the project's sessions, the median share of the model's window, and the number of sessions measured; and SHALL show the view's median starting context per week of session start with its 25th to 75th percentile. A project with no measured session SHALL show no figure, not zero.

#### Scenario: Two projects
- **WHEN** `foo` sessions start at 20,000, 24,000 and 70,000 tokens and `bar` sessions at 8,000 and 9,000
- **THEN** `foo` shows a median of 24,000 and `bar` a median of 8,500, each with its 10th and 90th percentile and its sessions count

#### Scenario: Window share
- **WHEN** a session starts at 50,000 tokens and its window resolves to 200,000
- **THEN** that session's share of the window is 25%

### Requirement: Draw the spread of starting context
The page SHALL draw each project's 10th to 90th percentile range with its median marked, every project on one token scale, with the 30,000-token threshold of the large-start tip marked on it. It SHALL chart the weekly medians with their band on a labelled token axis, with weeks placed by date, and SHALL mark a week with fewer than 3 sessions as resting on few sessions.

#### Scenario: Spread is visible
- **WHEN** `foo` has a 10th percentile of 20,800 and a 90th percentile of 60,800, and `bar` 8,100 and 8,900
- **THEN** `foo`'s range is drawn many times wider than `bar`'s on the same scale, and crosses the 30,000-token mark

#### Scenario: A week with few sessions
- **WHEN** one week holds 2 sessions and the next 40
- **THEN** both weeks are on the trend, and the first is marked as resting on few sessions

#### Scenario: A week with no session
- **WHEN** sessions started in the weeks of 2 and 16 November and none in the week of 9 November
- **THEN** the trend leaves a gap at 9 November and does not draw the two weeks as neighbours

### Requirement: Resolve a session's context window
A session's context window SHALL be the window its source stated (a Codex turn's `model_context_window`, or the window a Grok compaction notice states), else the `context` the price table gives the session's peak model, else unknown. Window shares SHALL be computed only for sessions with a known window, and the page SHALL say how many sessions in the view have one.

#### Scenario: Codex session
- **WHEN** a Codex session's turns stated a window of 258,400 and the price table has no window for its model
- **THEN** its window is 258,400

#### Scenario: Grok session
- **WHEN** a Grok session's compaction notice states a window of 256,000, and another Grok session has no compaction and its model has `context` 2,000,000 in the price table
- **THEN** the first session's window is 256,000 and the second's is 2,000,000

#### Scenario: Claude Code session
- **WHEN** a Claude Code session's peak model has `context` 1,000,000 in the price table
- **THEN** its window is 1,000,000

#### Scenario: Unknown window
- **WHEN** a session's source stated no window and its model has no `context` in the price table
- **THEN** its window is unknown, it takes no part in any share, and the view's count of sessions with a window leaves it out

### Requirement: Show how context grows
The page SHALL chart the median context (prompt tokens) at each turn index over the view's sessions with at least that many turns, up to turn 100 and only for indexes with at least 5 sessions, and the same curve for each of the five projects with the most sessions. It SHALL show the median tokens added per user prompt, for the view and per project, where a session's added tokens are the sum of the rises between consecutive turns (a fall, as after a compaction, adds nothing).

#### Scenario: Curve points need sessions
- **WHEN** 12 sessions have 10 or more turns and 3 sessions have 11 or more
- **THEN** the curve shows turn 10 and stops before turn 11

#### Scenario: Added per prompt
- **WHEN** a session's turns are at 20,000, 30,000, 45,000, then 25,000 after a compaction, then 32,000, over 2 prompts
- **THEN** its added tokens are 32,000 and its tokens added per prompt are 16,000

#### Scenario: Per-project growth without a compaction
- **WHEN** the view has two projects and no session compacted
- **THEN** the page still shows each project's tokens added per prompt

### Requirement: Read the growth chart by sessions, share and project
The growth chart SHALL show, at each turn index, how many sessions the point rests on. It SHALL offer the same curves as a share of each session's window, over the sessions with a known window, with the near-limit share of 80% marked; the token curves SHALL carry no limit mark. Selecting a project in the legend SHALL draw that project alone against the view, with its 25th to 75th percentile band, and selecting it again SHALL restore every project.

#### Scenario: Sessions left at a turn
- **WHEN** 60 sessions reach turn 5 and 7 reach turn 40
- **THEN** the chart shows 60 sessions at turn 5 and 7 at turn 40

#### Scenario: Share of the window
- **WHEN** the user switches the chart to share of the window, and a session with a 200,000-token window is at 150,000 tokens at turn 30
- **THEN** that session counts as 75% at turn 30, and sessions with no known window take no part in the share curve

#### Scenario: Isolate a project
- **WHEN** the user selects `foo` in the legend
- **THEN** the chart draws the view's curve and `foo`'s curve with `foo`'s band, and no other project

### Requirement: Show the way to the first compaction
For the view's sessions with a compaction, the page SHALL show how many there are, the median number of turns before the first compaction, and the median active minutes before it, where active time leaves out every pause over 20 minutes, as a session's duration does. It SHALL show the same per project.

#### Scenario: Session compacted after a pause
- **WHEN** a session makes 14 turns in 30 minutes, pauses for 3 hours, makes 6 turns in 10 minutes and then compacts
- **THEN** it counts 20 turns and 40 active minutes before its first compaction

#### Scenario: No compaction in the view
- **WHEN** no session in the view compacted
- **THEN** the section says so and shows no medians

### Requirement: Show peak fill by window size
The page SHALL group the view's sessions with a known window by that window and show, for each window, how many sessions peaked under 25%, 25 to 50%, 50 to 80%, 80 to 90% and at or over 90% of it. Each window SHALL be drawn as one bar whose segments are those groups as shares of the window's sessions, with each segment's count and share readable.

#### Scenario: Two window sizes
- **WHEN** the view holds 1,000,000-token sessions and 258,400-token sessions
- **THEN** each window shows its own five counts, and the counts of a window add up to its sessions

#### Scenario: Threshold is a segment edge
- **WHEN** a session peaks at 79% of its window and another at 81%
- **THEN** the first is in the 50 to 80% group and the second in the 80 to 90% group

#### Scenario: Windows compare by share
- **WHEN** 2 of 4 sessions with one window and 50 of 100 with another peaked under 25%
- **THEN** both windows draw that segment at half the bar's width

### Requirement: Drill from a peak-fill group to its sessions
Selecting a segment of a window's bar SHALL list the sessions in it, newest first, at most 20, and selecting a session SHALL open its session sheet. The list SHALL hold only sessions on the session map, which carries the 1,000 newest sessions with a measured start, a known window and a recorded peak. When the list shows fewer sessions than the segment counts, the page SHALL say how many it shows of how many, and that the list covers the sessions on the map.

#### Scenario: Drill into a segment
- **WHEN** the user selects the 80 to 90% segment of the 200,000-token window, which holds 3 sessions
- **THEN** the page lists those 3 sessions, and selecting one opens its session sheet with the page's filters kept

#### Scenario: Segment larger than the list
- **WHEN** the user selects a segment that holds 30 sessions, all on the map
- **THEN** the page lists the 20 newest

#### Scenario: Sessions off the map
- **WHEN** the user selects a segment that holds 5 sessions and only 3 are on the session map
- **THEN** the page lists those 3 and says it shows 3 of 5, because the list covers the sessions on the map

### Requirement: Show what fills context
The page SHALL show, over the view's main-thread tool calls with a known result size, the summed result size by tool and by MCP server, each with its calls, its median, 95th percentile and largest result and an estimated token count labelled as an estimate. The figures SHALL be shown once, in the largest contributors table, with no second table of the same rows. The results of calls made inside subagent transcripts SHALL be summed apart, as bytes that never entered the main thread's context.

#### Scenario: By tool
- **WHEN** 40 main-thread `Read` results total 2,000,000 bytes and 10 `Bash` results total 300,000
- **THEN** `Read` leads with 2,000,000 bytes and about 500,000 estimated tokens, and `Bash` follows

#### Scenario: Subagent results apart
- **WHEN** a session's subagent transcripts hold 5,000,000 bytes of tool results and its main thread 800,000
- **THEN** the main-thread figures count 800,000 bytes and the subagent figure 5,000,000

#### Scenario: One table
- **WHEN** the user opens the What fills context section
- **THEN** it shows the largest contributors table and no separate By tool or By MCP server table

### Requirement: Chart the largest contributors
The page SHALL chart the ten tools, or MCP servers, with the largest summed size, each beside the range from its median to its 95th percentile result, with its calls and its largest result, and SHALL fold the rest into one "Other" total. The total bars SHALL scale to the largest of the named rows; the Other row SHALL show its total with no bar. The main-thread and subagent totals SHALL be drawn as two parts of one bar.

#### Scenario: Many small or a few huge
- **WHEN** `Read` totals 2,000,000 bytes over 400 results with a 95th percentile of 12,000, and `Bash` totals 2,000,000 over 8 results with a 95th percentile of 900,000
- **THEN** the two tools show equal totals, and `Bash`'s range sits far above `Read`'s

#### Scenario: More than ten tools
- **WHEN** 14 tools have results with a known size
- **THEN** the chart shows the 10 with the largest totals and one "Other" row summing the remaining 4

#### Scenario: A long tail
- **WHEN** 30 small tools sum to more than the largest named tool
- **THEN** the largest named tool's bar is full, and the Other row has its total and no bar

### Requirement: Show and sort every contributor
A "Show all N" control SHALL list every tool, or MCP server, in the largest contributors table, with no Other row, and a second activation SHALL fold them again.

#### Scenario: Show all
- **WHEN** 14 tools have results with a known size and the user selects "Show all 14 tools"
- **THEN** the table lists all 14 and no Other row

### Requirement: Sort the contributors table
The Name, Calls, Total, Typical result and Largest columns SHALL sort the rows, the Typical result column by the median. The rows SHALL start ordered by total, largest first. Folded, the ten shown SHALL stay the ten with the largest totals whatever the sort: the sort orders them, and the Other row stays last. A column's scale SHALL sit in its header outside the sort button, so the button is named for the column alone.

#### Scenario: Sort by calls
- **WHEN** the user sorts the folded table by Calls
- **THEN** the ten largest tools by total are listed, the one with the most calls first, and the Other row is last

### Requirement: Estimate tokens from bytes
An estimated token count SHALL be the result size in bytes divided by 4, rounded down, and SHALL be labelled as an estimate wherever it is shown.

#### Scenario: Estimate shown
- **WHEN** a tool's results total 1,003 bytes
- **THEN** its estimated tokens read as about 250 and are marked as an estimate

### Requirement: List the largest tool results
The page SHALL list the 25 largest main-thread tool results in the view, each with its tool, MCP server when it has one, its input summary, its size, its estimated tokens, its time, its project and source, and its session, and selecting one SHALL open that session's sheet.

#### Scenario: Open a session from a result
- **WHEN** the user selects the largest result, a 900,000-byte `Bash` output in session `s7`
- **THEN** the session sheet for `s7` opens and the page keeps its filters

### Requirement: Show context cost
The page SHALL show, for the view and per project, the estimated cache-read cost, the cost of requests priced on the long-prompt tier with their count, the cache-hit ratio (cache read tokens over all prompt tokens), and the total estimated cost. Costs SHALL use the same prices and tier as the Cost page, and SHALL read as unknown, not zero, when no request is priced.

#### Scenario: Long-tier spend
- **WHEN** 30 of a project's requests were priced on the long-prompt tier for $12 of its $100
- **THEN** the project shows 30 long-tier requests at $12

#### Scenario: Unpriced view
- **WHEN** every request in the view used a model with no price
- **THEN** the cost figures read as unknown

### Requirement: Find the sessions where caching broke
A cache break SHALL be a main-thread request, not the session's first turn, with at least 20,000 prompt tokens of which less than half were cache reads. Its cause SHALL be `model_switch` when its model differs from the previous main-thread request's, else `expired` when more than the cache lifetime passed since that request, else `other`. The page SHALL list the sessions with a break, most uncached tokens first, at most 25, each with its breaks by cause and the uncached tokens those breaks cost.

#### Scenario: Model switch
- **WHEN** a session's turn on model A reads 80,000 tokens from cache, and the next turn, 20 seconds later on model B, has 85,000 prompt tokens with 0 cache reads
- **THEN** the second turn is a cache break with cause `model_switch`

#### Scenario: Cache expired
- **WHEN** two consecutive turns of a Claude Code session on the same model are 12 minutes apart and the second has 60,000 prompt tokens with 1,000 cache reads
- **THEN** the second turn is a cache break with cause `expired`

#### Scenario: One-hour cache
- **WHEN** a turn writes its prompt to the 1-hour cache, and the next turn on the same model, 12 minutes later, has 60,000 prompt tokens with no cache reads
- **THEN** the second turn is a cache break with cause `other`, not `expired`

#### Scenario: Cache writes are uncached
- **WHEN** a break turn has 60,000 prompt tokens, 59,990 of them written to the cache and 10 plain input
- **THEN** the break counts 60,000 uncached tokens

#### Scenario: Small request
- **WHEN** a request has 9,000 prompt tokens and no cache reads
- **THEN** it is not a cache break

#### Scenario: More sessions than the list holds
- **WHEN** 40 sessions in the view have a cache break
- **THEN** the drawer lists the 25 with the most uncached tokens and says it shows 25 of 40

### Requirement: Cache lifetime of a break
A cache break's `expired` cause SHALL use the cache lifetime of its session's source: 1 hour when the previous request wrote to the 1-hour cache, else 30 minutes for a Codex session, else 5 minutes. Grok's logs state no cache lifetime, so a break of a Grok session SHALL never be `expired`: its cause SHALL be `model_switch` when its model differs from the previous main-thread request's, else `other`.

#### Scenario: Codex pause within its cache lifetime
- **WHEN** two consecutive turns of a Codex session on the same model are 10 minutes apart and the second has 60,000 prompt tokens with 1,000 cache reads
- **THEN** the second turn is a cache break with cause `other`, not `expired`

#### Scenario: Codex cache expired
- **WHEN** two consecutive turns of a Codex session on the same model are 40 minutes apart and the second has 60,000 prompt tokens with 1,000 cache reads
- **THEN** the second turn is a cache break with cause `expired`

#### Scenario: Grok pause
- **WHEN** two consecutive turns of a Grok session on the same model are 2 hours apart and the second has 60,000 prompt tokens with 1,000 cache reads
- **THEN** the second turn is a cache break with cause `other`, not `expired`

### Requirement: Give data-driven tips
The page SHALL show only triggered tips from fixed rules and thresholds, or say none fired. Each tip SHALL give severity, title, evidence, advice and matching sessions. The first SHALL show advice and session count immediately and link to any matches. A compact strip below the lede SHALL show up to four tips before "Show N more". Even expanded, it SHALL leave the tabs and first Starting context mark visible at 1440 × 900.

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

### Requirement: Order the tips
Tips SHALL be ordered by severity, critical before warning, and within a severity in the rules' fixed order.

#### Scenario: Two tips
- **WHEN** the large-start tip fires as a warning and the near-limit tip fires as critical
- **THEN** the near-limit tip is listed first

### Requirement: Tip about a large starting context
The large-start rule SHALL fire when a project in the view has a median starting context of at least 30,000 tokens. Its evidence SHALL name the 5 projects with the largest medians, their medians and window shares, and count the others. Its advice SHALL say to trim the instruction files and review the configured MCP servers, naming where each agent of the matching sessions configures them; for Grok sessions it SHALL name no agent-specific file or command.

#### Scenario: Rule fires
- **WHEN** project `foo` sessions start at a median of 42,000 tokens
- **THEN** the tip names `foo` with 42,000 tokens, and its matching sessions are `foo` sessions starting at 30,000 tokens or more

#### Scenario: Below the threshold
- **WHEN** every project's median starting context is under 30,000 tokens
- **THEN** the large-start tip is not shown

#### Scenario: Codex sessions
- **WHEN** every matching session is a Codex session
- **THEN** the advice names `AGENTS.md` and `codex mcp list`, and not `CLAUDE.md` or `claude mcp list`

#### Scenario: Grok sessions
- **WHEN** every matching session is a Grok session
- **THEN** the advice says to trim the instruction files and review the configured MCP servers, and names none of `CLAUDE.md`, `AGENTS.md`, `claude mcp list` or `codex mcp list`

### Requirement: Name only the MCP servers the transcripts record
The large-start tip SHALL list the MCP servers called in the named projects in the view, with their call counts, fewest first, and SHALL say that servers configured but never called leave no trace in transcripts, so the list shows only the ones that were called.

#### Scenario: Honest about MCP servers
- **WHEN** the large-start tip is shown for a project whose sessions called `github` 40 times and `figma` twice
- **THEN** the tip lists `figma` (2) before `github` (40) and says that only MCP servers that were called can be listed

### Requirement: Tip about frequent compactions
The frequent-compactions rule SHALL fire when a session in the view compacted 3 or more times, as a warning, or critical at 6 or more. Its evidence SHALL give the number of such sessions and the median turns and active minutes before the first compaction. Its advice SHALL say to start a new session between tasks and to compact before the context fills, with the commands of the matching sessions' agents; for Grok sessions it SHALL name no agent-specific command.

#### Scenario: Three compactions
- **WHEN** one session in the view compacted 3 times and no session more
- **THEN** the tip is shown as a warning and that session matches it

#### Scenario: Claude Code sessions
- **WHEN** every matching session is a Claude Code session
- **THEN** the advice names `/clear` and `/compact`

#### Scenario: Codex sessions
- **WHEN** every matching session is a Codex session, on a Codex-only view or not
- **THEN** the advice names `/new` and `/compact`, and not `/clear`

#### Scenario: Both agents
- **WHEN** the matching sessions include Claude Code and Codex sessions
- **THEN** the advice names `/clear` for Claude Code and `/new` for Codex

#### Scenario: Grok sessions
- **WHEN** every matching session is a Grok session
- **THEN** the advice says to start a new session between tasks and to compact before the context fills, and names neither `/clear` nor `/new`

### Requirement: Tip about sessions near the limit
The near-limit rule SHALL fire, as critical, when a session in the view peaked at 80% or more of its window. Context and Activity SHALL both use the session's positive stated window, else the price table's positive window for the peak model, else unknown. An unknown window SHALL never match. The evidence SHALL give the count of such sessions and the highest share, and the advice SHALL say to start the next task in a new session.

#### Scenario: Session at 85%
- **WHEN** a session peaked at 85% of a 200,000 window
- **THEN** the tip is shown as critical and that session matches it

#### Scenario: Stated window
- **WHEN** a Codex session states a 258,400-token window and peaked at 90% of it
- **THEN** the tip and Activity both count it against the stated window even if the price table gives a different size

#### Scenario: Unusable size
- **WHEN** the stated size is zero and the peak model has no known window
- **THEN** the session has no window share and does not trigger the tip

### Requirement: Tip about large tool results
The large-results rule SHALL fire when a main-thread tool result in the view is 100,000 bytes or more, as a warning, or critical at 400,000 bytes or more. Its evidence SHALL give the count of such results, their total estimated tokens and the tools and MCP servers that produced them. Its advice SHALL name a remedy per tool: `Read` with offset and limit, shell output through `head`, `tail` or `grep`, search tools with a result cap, and a subagent for bulk reading.

#### Scenario: Large Bash output
- **WHEN** a 250,000-byte `Bash` result is in the view
- **THEN** the tip is shown as a warning, names `Bash` and advises piping shell output through `head`, `tail` or `grep`

### Requirement: Tip about cache breaks
The cache-breaks rule SHALL fire when a session in the view has 2 or more cache breaks. Its evidence SHALL give the sessions, the breaks by cause and the uncached tokens, and the view's cache-hit ratio. Its advice SHALL say to keep one model through a session when most breaks are model switches, to keep turns within the cache lifetime or accept the cost when most are expiries (5 minutes in Claude Code, 30 in Codex), and that the prompt changed before its cached part when most are `other`.

#### Scenario: Model switches
- **WHEN** a session has 3 cache breaks, 2 of them model switches
- **THEN** the tip is shown, counts 2 model switches, and advises keeping one model through a session

#### Scenario: Expiries
- **WHEN** most of the cache breaks of the sessions that fire the tip are expiries
- **THEN** the advice says to keep turns within the cache lifetime and names 5 minutes for Claude Code and 30 minutes for Codex

#### Scenario: Other causes
- **WHEN** most of the cache breaks of the sessions that fire the tip have cause `other`
- **THEN** the advice says something before the cached part of the prompt changed, such as the system prompt, the tool set or an edited earlier message

### Requirement: Tip about long-tier spend
The long-tier rule SHALL fire when the view's long-prompt-tier cost is at least $1 and at least 10% of the view's estimated cost. Its evidence SHALL give that cost, its share, the number of long-tier requests and the models' long-prompt thresholds. Its advice SHALL say to `/compact` or start a new session before the prompt crosses the threshold, naming `/new` for Codex sessions.

#### Scenario: Long tier at 20%
- **WHEN** the view costs $50 and $10 of it was priced on the long tier
- **THEN** the tip is shown with $10 and 20%

#### Scenario: Small long-tier spend
- **WHEN** the view's long-tier cost is $0.40
- **THEN** the tip is not shown

### Requirement: Drill from a tip to its sessions
Selecting a tip's sessions SHALL list the matching sessions, up to 20, newest first, with the number left out when there are more, each with its title, project, source and start time; selecting one SHALL open its session sheet. The open tip SHALL be kept in the URL with the shared filters, and browser Back SHALL close it.

#### Scenario: Open the sessions of a tip
- **WHEN** the user selects "25 sessions" on the near-limit tip
- **THEN** a list of the 20 newest matching sessions opens, says 5 more are left out, and the URL records the tip

#### Scenario: Open a session
- **WHEN** the user selects a session in the list
- **THEN** its session sheet opens over the Context page, and Back returns to the list

### Requirement: Say when the store needs a rebuild
When any tool call in the view has no result size, or any session in the view compacted without a recorded first compaction, the page SHALL say that the store holds sessions from before this version and that `ai-ledger rebuild`, with the app stopped, fills the missing figures. Figures over the known rows SHALL still be shown.

#### Scenario: Store before the rebuild
- **WHEN** 3,000 of the view's 4,000 tool calls have no result size
- **THEN** the page says 1,000 of 4,000 calls carry a size and names `ai-ledger rebuild`

#### Scenario: Rebuilt store
- **WHEN** every tool call in the view has a result size
- **THEN** no rebuild notice is shown

### Requirement: Offer the growth chart as a table
Under the growth chart, a "Show data table" button SHALL expose `aria-expanded` and, when expanded, show a named table with one row per turn the chart draws: the turn, the view's median context, its 25th and 75th percentile, its sessions, and the median of each project drawn separately. The table SHALL be closed on every page load and SHALL NOT be rendered while closed.

#### Scenario: Show the table
- **WHEN** the user selects "Show data table" under the growth chart, which draws two projects
- **THEN** a table lists each turn with the median, percentiles and sessions, and a column of medians for each project, and the button reads "Hide data table"

#### Scenario: A project's curve has ended
- **WHEN** a project's curve stops at turn 3 and the table shows turn 5
- **THEN** that project's cell for turn 5 reads as a dash

#### Scenario: Closed
- **WHEN** the page loads
- **THEN** the table is not in the page

### Requirement: Offer the weekly start chart as a table
Under the chart of the median starting context per week, a "Show data table" button SHALL expose `aria-expanded` and, when expanded, show a named table with one row per week: the week's start, the median tokens and the sessions. The table SHALL be closed on every page load and SHALL NOT be rendered while closed.

#### Scenario: Show the weeks
- **WHEN** the user selects "Show data table" under the weekly chart
- **THEN** a table lists every week with its median start and sessions

### Requirement: Dismiss the growth chart's reading with Escape
The growth chart SHALL be a focusable group named for its contents, SHALL read a turn with the arrow keys, Home and End, and SHALL clear that reading when the user presses Escape or leaves it.

#### Scenario: Escape
- **WHEN** the user reads a turn with the right arrow key and presses Escape
- **THEN** the turn's readout is cleared and focus stays on the chart

### Requirement: Map the view's sessions
The page SHALL chart each of the view's sessions with a measured start, a known window and a peak as one mark, placed by starting context and peak share of the window, with the 30,000-token and 80% lines and each quadrant they make named where its name fits. A compacted session's mark SHALL differ by more than colour. A mark SHALL give the session's details; selecting it SHALL open its sheet. The chart SHALL show at most the 1,000 newest such sessions and say how many it shows of how many.

#### Scenario: Heavy start, full window
- **WHEN** a session starts at 60,000 tokens and peaks at 180,000 of a 200,000-token window
- **THEN** its mark sits right of the 30,000-token line and above the 80% line, in the quadrant named Heavy and full

#### Scenario: A narrow map at a large text size
- **WHEN** the map is 343px wide and the browser's text size is 200%
- **THEN** a quadrant's name that does not fit in its quadrant is left out of the plot, and the quadrant buttons under the map still name all four quadrants

#### Scenario: Open a session from the map
- **WHEN** the user selects the mark of session `s7`
- **THEN** the session sheet for `s7` opens and the page keeps its filters

#### Scenario: Unknown window
- **WHEN** a session has a measured start and no known window
- **THEN** it has no mark, and the count the chart states leaves it out

#### Scenario: More sessions than the chart shows
- **WHEN** the view has 3,412 sessions that qualify
- **THEN** the chart shows the 1,000 newest and says it shows 1,000 of 3,412

#### Scenario: Compacted session
- **WHEN** a session compacted twice
- **THEN** its mark differs in shape from a session that never compacted, and its details say 2 compactions

### Requirement: Show cache use over time
The page SHALL chart, per day of the view, or per week when its first request is more than 60 days old, the prompt tokens not read from the cache (uncached input and cache writes), the cache breaks by cause and the cache-hit ratio, each on its own track over the same buckets. Cache reads SHALL show only on request. The buckets SHALL add up to the cache-hit ratio of the view's requests that carry a time. The chart SHALL say a break's cause is inferred, and SHALL NOT stack costs.

#### Scenario: A day's ratio
- **WHEN** a day's requests read 900,000 tokens from the cache, wrote 60,000 and sent 40,000 uncached
- **THEN** that day's bar shows 40,000 uncached input and 60,000 cache write, and no cache-read segment

#### Scenario: Hit-ratio track
- **WHEN** that day is charted
- **THEN** its cache-hit ratio of 90% shows on its own track under the same day, not on a second axis over the bars

#### Scenario: Cache reads on request
- **WHEN** the user turns cache reads on
- **THEN** each bar gains a cache-read segment on top, the token axis rescales to the prompt tokens, the track's total counts the prompt tokens, and the control is pressed

#### Scenario: Reading a day
- **WHEN** the user reads that day with the arrow keys, cache reads off
- **THEN** the readout gives 40k uncached input, 60k cache write, 900k cache read and a 90% cache-hit ratio, and the data table has the same columns

#### Scenario: Breaks by cause
- **WHEN** a day has 2 cache breaks from a model switch and 1 from an expired cache
- **THEN** that day shows 3 breaks under its bar, 2 as model switches and 1 as expired

#### Scenario: Long view
- **WHEN** the view's first request is 200 days old
- **THEN** the chart shows one bucket per week

#### Scenario: Day with no request
- **WHEN** the view has requests on 3 and 5 November and none on 4 November
- **THEN** every track leaves 4 November empty and the ratio line does not join 3 and 5 November

#### Scenario: Request with no time
- **WHEN** a request in the view carries no time
- **THEN** it is in no bucket, and it still counts in the Cost section's cache-hit ratio

### Requirement: Lead with the typical start
The Context lede SHALL state the view's median starting context and, when known, its median share of the window. The number of sessions that compacted SHALL show in the Growth vitals, as that many of the view's sessions, not in the lede.

#### Scenario: Lede and compactions
- **WHEN** the view's median start is 24,000 tokens, 12% of the window, and 9 of 40 sessions compacted
- **THEN** the lede states 24,000 tokens and 12% of its window, and the Growth vitals show 9 sessions compacted of 40

### Requirement: Group the sections in three tabs
Below the tips, three tabs SHALL replace the section index. Overhead and pressure covers starting context, window grids, window pressure and the session map. Growth and bloat covers growth, context contents and largest tool results. Cache health covers cache use, project costs and sessions with broken caching. Phones SHALL show Start, Growth and Cache with the full description above the selected panel. The URL SHALL retain any nondefault tab. The first is default.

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

### Requirement: Operate the tabs from the keyboard
The tabs SHALL follow the WAI-ARIA tabs pattern. A tablist holds the tabs, and only the selected tab is a tab stop. The right and left arrow keys select the next and previous tab, wrapping. Home and End select the first and last. Selecting a tab moves focus to it, scrolls it into the strip on a narrow screen and shows its panel. Each tab controls its own panel, named by the tab; the selected panel takes focus after the tablist.

#### Scenario: Arrow keys
- **WHEN** focus is on Overhead and pressure and the user presses the right arrow key
- **THEN** Growth and bloat is selected, has focus, and its panel shows

#### Scenario: Wrap
- **WHEN** Cache health has focus and the user presses the right arrow key
- **THEN** Overhead and pressure is selected

### Requirement: Draw each project's window as a grid
On Overhead and pressure, the page SHALL draw the Project page's window grid as a small grid for each of the six projects with the most sessions that have a measured start, a known window and a peak. Each grid SHALL draw, and state as shares, the median start, median peak and free space of those same sessions, with its project and window. With a project selected, the page SHALL draw that project's one full grid with its legend instead.

#### Scenario: Several projects
- **WHEN** eight projects have such sessions, and `p0`, with the most, starts at a median 10% of a 200k window and peaks at 40%
- **THEN** six grids are drawn, `p0` first, filling 20 cells as start, 60 as added by the peak and 120 free, and the page says it shows 6 of 8 projects

#### Scenario: Ranked by the sessions drawn
- **WHEN** `bar` has 100 measured starts but one session with a known window and a peak, and `foo` has 30 such sessions
- **THEN** `foo`'s grid comes before `bar`'s, and `bar`'s grid draws and states its one session's start and peak

#### Scenario: Figures match the cells
- **WHEN** a grid's median start is 60% of the window and its median peak is no higher
- **THEN** it fills 120 cells as start, none as added and 80 free, and states Start 60%, Peak 60% and Free 40%

#### Scenario: One project
- **WHEN** the user selects project `foo`, which has sessions with a measured start, a known window and a peak
- **THEN** the page draws `foo`'s full grid, with its legend, and no small grids

### Requirement: Show the overhead list with one project selected
With a project selected that has a context snapshot, the page SHALL show the Project page's list of what loads before the first prompt: in the project's full grid, or with the snapshot alone when there is no grid to draw, as the Project page does. No small grid SHALL carry the list. Selecting another project SHALL draw that project's list closed.

#### Scenario: One project with a snapshot
- **WHEN** the user selects project `foo`, which has a context snapshot
- **THEN** `foo`'s full grid carries the closed list "What loads before your first prompt", as on the Project page, and no small grid has one

#### Scenario: Another project selected
- **WHEN** the list of `foo` is open and the user selects project `bar`, which has a snapshot
- **THEN** `bar`'s list is closed

### Requirement: Keep the previous project's overhead list closed and inert
While the page still shows the previous project's figures, the selected project's payload loading or failed, the overhead list it shows SHALL start closed, and every name in it SHALL be plain text, opening neither a sheet nor a menu.

#### Scenario: Another project still loading
- **WHEN** the list of `foo` is open and the user selects project `bar`, whose figures are still loading or failed to load
- **THEN** the list the page still shows is closed, and opened, no server or skill name in it is a button

### Requirement: Name sessions by their title on the map
The session map's tooltip, readout and data table, the quadrant lists and the peak-fill lists SHALL name a session by its title, else by its short id. In a table, a titled session's short id SHALL show under its title.

#### Scenario: A titled session
- **WHEN** the user reads the mark of a session titled "Fix the login redirect"
- **THEN** the tooltip and the readout start with "Fix the login redirect", and its table row shows the title over its short id

### Requirement: Narrow window pressure to a quadrant of the map
The 30,000-token and 80% lines SHALL cut the session map into four named quadrants: Lean, Heavy start, Grew full and Heavy and full. A button per quadrant SHALL give its count. Selecting a quadrant, by its button or by a click on the plot away from any mark, SHALL count only its sessions on the map in the peak-fill bars, dim the other marks and list its 20 newest sessions. Escape, Clear or selecting it again SHALL clear it; Clear SHALL leave focus on the quadrant's button.

#### Scenario: Select by keyboard
- **WHEN** the user focuses the Grew full button and presses Enter
- **THEN** the button is pressed, the peak-fill bars count the Grew full sessions on the map alone and say so, and a list names those sessions, newest first

#### Scenario: Clear with Escape
- **WHEN** a quadrant is selected and the user presses Escape on its button or on the map, while reading a mark or not
- **THEN** that one press dismisses any reading, clears the quadrant, and the bars count every session again

#### Scenario: Many sessions in a quadrant
- **WHEN** 25 sessions on the map are in Lean and the user selects it
- **THEN** the list names the 20 newest and says it shows 20 of 25

#### Scenario: Click the plot
- **WHEN** the user clicks the top right of the map, away from any mark
- **THEN** Heavy and full is selected and no session sheet opens

### Requirement: Keep the cache chart's stacks in their tracks
On the cache chart's bars and breaks strip, a part above zero SHALL be drawn at least 1px tall with 2px of surface between parts. A stack SHALL be its total's scaled height, the other parts shrinking to make room, so no stack rises past its track and none is drawn taller than a stack of a larger total. In a stack too short to hold every part's minimum, the gaps SHALL shrink first, so each nonzero part stays visible.

#### Scenario: A tall bar with thin parts
- **WHEN** a day's bar is almost all uncached input, with a few tokens of cache write and, with cache reads on, of cache read
- **THEN** each thin part shows at least 1px tall and the bar is as tall as its total drawn to scale

#### Scenario: The busiest day's breaks
- **WHEN** the busiest day has 998 breaks from a model switch, 1 expired and 1 other
- **THEN** its stack fills the 48px strip exactly, and each cause shows at least 1px tall

#### Scenario: A short stack of several causes
- **WHEN** one day has 1 break of each cause and another has 40 breaks from a model switch
- **THEN** the first day's stack is not taller than the second's

### Requirement: Fit the large-results advice to the agents
The large-results advice SHALL name a subagent only for Claude Code, judged by the agents of the sessions that produced the large results: not when every such session is a Codex or Grok one, and for Claude Code alone when Claude Code and another agent produced them. When a Codex or Grok result's tool has no remedy of its own, the advice SHALL also say to ask for a smaller part of the output, whatever the other results. A Grok `run_terminal_command` result SHALL take the shell remedy.

#### Scenario: Codex sessions
- **WHEN** every large result in the view comes from a Codex session, with a large `exec_command` result
- **THEN** the advice names `head`, `tail` or `grep` and no subagent

#### Scenario: Grok sessions
- **WHEN** every large result in the view comes from a Grok session, with a large `run_terminal_command` result
- **THEN** the advice names `head`, `tail` or `grep` and no subagent

#### Scenario: Both agents
- **WHEN** the large results in the view come from Claude Code and Codex sessions
- **THEN** the advice says to hand bulk reading to a subagent in Claude Code

#### Scenario: A Codex result outside the matching sessions
- **WHEN** the source is Codex and a large `exec_command` result falls in the range, but its session's requests all fall before it
- **THEN** the advice names no subagent

#### Scenario: A Claude Code Read and a Codex tool with no remedy
- **WHEN** a large `Read` result of a Claude Code session and a large `view_image` result of a Codex session fire the tip
- **THEN** the advice names `Read` with offset and limit, says to ask for a smaller part of the output, and names a subagent for Claude Code

### Requirement: Zoom the cache chart
In a view of 14 days or weeks or more, the cache chart SHALL show a zoom control under the bucket labels that narrows the buckets the chart shows, down to 7. A day or week with no request counts as one. The control SHALL NOT show in a view of fewer. The three tracks SHALL show the same buckets and keep the scales of the whole view while zoomed. The zoom SHALL return to every bucket when the view changes. Turning cache reads on or off SHALL keep it.

#### Scenario: Zoom in
- **WHEN** the user drags the zoom control's handles to Oct 11 and Oct 20 in a 30-day view
- **THEN** the chart shows those ten days, wider, with the bars, the breaks and the ratio line on the same scales as before

#### Scenario: Few buckets
- **WHEN** the chart shows 11 weeks
- **THEN** no zoom control shows

#### Scenario: Three tracks
- **WHEN** the chart is zoomed to Oct 11 to Oct 20
- **THEN** the bars, the breaks and the ratio line all show those ten days, and Oct 15's ratio point is over Oct 15's bar

#### Scenario: Cache reads keep the zoom
- **WHEN** the chart is zoomed to Oct 11 to Oct 20 and the user turns cache reads on
- **THEN** the chart still shows those ten days, with the cache-read parts on its bars

#### Scenario: Another view
- **WHEN** the chart is zoomed and the user selects another project
- **THEN** the chart shows every day of the new view

### Requirement: Zoom the cache chart from the keyboard
With the cache chart focused in a view that shows the zoom control, plus (or `=`) SHALL halve the buckets shown, around the bucket being read or the newest, and minus SHALL double them. A "Show all days" or "Show all weeks" button SHALL show while the chart is zoomed, show every bucket again and return the focus to the chart. The chart's polite status SHALL say the days or weeks shown after each change. Zooming SHALL NOT change the page's address, its requests or the data table.

#### Scenario: Plus
- **WHEN** the chart shows 30 days, the user reads Oct 15 and presses plus
- **THEN** the chart shows 15 days around Oct 15, and the status says the days shown, such as "Showing Oct 11 to Oct 25, 15 of 30 days."

#### Scenario: Show all
- **WHEN** the chart is zoomed and the user selects "Show all days"
- **THEN** every day shows, the status says "Showing all 30 days.", the button goes and the focus is on the chart

#### Scenario: A reading outside the days shown
- **WHEN** the chart is zoomed to Oct 11 to Oct 20 and the user presses Home
- **THEN** the first day is read, and the days shown move to include it

#### Scenario: Weeks
- **WHEN** the chart shows 20 weeks and the user zooms to six of them
- **THEN** the status names weeks, such as "Showing the weeks of Oct 5 to Nov 9, 6 of 20 weeks."

#### Scenario: No zoom control
- **WHEN** the chart shows 11 weeks and the user presses plus
- **THEN** nothing changes, and the chart's label names no zoom keys

#### Scenario: The data table
- **WHEN** the chart is zoomed to ten days and the user opens its data table
- **THEN** the table lists every day of the view

### Requirement: Read a day or week with no data
On the cache chart and the weekly start chart, the arrow keys and the pointer SHALL read a day or week that has no request, or no session, as they read any other. The reading mark SHALL sit on it, and the tooltip and the live sentence SHALL say that it has none. Nothing else SHALL be drawn for it.

#### Scenario: A day with no request, by the keys
- **WHEN** the view has requests on 3 and 5 November and none on 4 November, the user reads 3 November on the cache chart and presses Right
- **THEN** 4 November is read: the tooltip says "No request" and the live sentence is "Nov 4, 2026: no request."

#### Scenario: A day with no request, by the pointer
- **WHEN** the pointer is over 4 November on any track of the cache chart
- **THEN** the reading mark is on 4 November across the three tracks, and the tooltip says "No request"

#### Scenario: A week with no session
- **WHEN** sessions started in the weeks of 2 and 16 November and none in the week of 9 November, and the user reads the week of 2 November on the weekly start chart and presses Right
- **THEN** the week of 9 November is read, and the live sentence is "Week of Nov 9: no session started."

### Requirement: Show a tooltip on the growth and weekly start charts
The growth chart and the weekly start chart SHALL show a tooltip at the turn or week being read, by the keys or the pointer, with the figures the live sentence gives: the median, the 25th to 75th percentile and the sessions. The growth chart's tooltip SHALL also give the median of each project drawn that has a point at that turn. The weekly start chart's tooltip SHALL say when the week rests on few sessions.

#### Scenario: A turn
- **WHEN** the user reads turn 12 on the growth chart, which draws two projects
- **THEN** a tooltip at turn 12 gives the median, the 25th to 75th percentile, the sessions and each project's median

#### Scenario: A project's curve has ended
- **WHEN** a project's curve stops at turn 3 and the user reads turn 5
- **THEN** the tooltip has no row for that project

#### Scenario: A week of few sessions
- **WHEN** the user reads a week that holds 2 sessions on the weekly start chart
- **THEN** the tooltip gives its median, its percentiles and its 2 sessions, and says it rests on few sessions

### Requirement: Keep a Context chart's reading on its point
When newer figures arrive for the same view, the cache, growth and weekly start charts SHALL keep the reading on the day, week or turn it was on, the cache chart SHALL keep its zoom on the same buckets, and the session map SHALL keep the reading on its session. The charts SHALL say nothing then, unless the words of a reading a key made have changed. A reading whose point is gone SHALL end, and a new view SHALL end the reading.

#### Scenario: A background ingest
- **WHEN** the user reads Nov 4 on the cache chart with the keys and a background ingest brings newer figures for the same view
- **THEN** the band, the tooltip and the reading stay on Nov 4, and nothing is said unless Nov 4's figures changed

#### Scenario: An earlier day appears
- **WHEN** the user reads Nov 4 on the cache chart and newer figures add a day before the first one shown
- **THEN** the reading is still on Nov 4, and a zoom on Nov 1 to Nov 10 still shows those days

#### Scenario: A session on the map
- **WHEN** the user reads a session on the map and newer figures add a newer session
- **THEN** the reading, the ring and the tooltip stay on the same session

#### Scenario: The session leaves the map
- **WHEN** the user reads the oldest session on a map of 1,000 sessions and newer figures push it off the map
- **THEN** the reading ends

#### Scenario: Another measure
- **WHEN** the user reads turn 12 on the growth chart and switches to share of the window
- **THEN** the reading ends

### Requirement: Keep each Context chart's plot at a larger text size
At a larger browser text size, the cache chart, the growth chart, the weekly start chart and the session map SHALL grow in height, so that each plot keeps the height it has at the default text size, with their labels at the larger size.

#### Scenario: Weekly start chart at 200% text
- **WHEN** the browser's text size is 200%
- **THEN** the weekly start chart's plot is as tall as at the default size, and its box is taller

#### Scenario: Session map at 200% text
- **WHEN** the browser's text size is 200%
- **THEN** the map's plot is as tall as at the default size, and a dot is read where it is drawn

### Requirement: Keep the cache chart's track titles inside the plot
Each track of the cache chart SHALL carry a title that names it and gives its figure for the view. In a plot too narrow for the title and the figure, the figure SHALL take a shorter form, and SHALL be left out when that does not fit either. A title still wider than the plot SHALL be cut with an ellipsis.

#### Scenario: Wide plot
- **WHEN** the cache chart is 800px wide
- **THEN** the bars' title reads "Tokens not read from the cache" with the view's total after it

#### Scenario: Phone width
- **WHEN** the cache chart is 343px wide
- **THEN** each track's title ends inside the plot, with its figure

#### Scenario: Phone width at 200% text
- **WHEN** the cache chart is 343px wide and the browser's text size is 200%
- **THEN** each track's title ends inside the plot, with its figure in the short form or left out

#### Scenario: Cache reads on
- **WHEN** the user turns cache reads on
- **THEN** the bars' title reads "Prompt tokens", and its figure counts the prompt tokens
