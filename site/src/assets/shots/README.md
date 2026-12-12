# Screenshots

Recorded from the synthetic demo store by `node tools/demo/record.mjs shots` (see `site/README.md`). Never edit or add a PNG by hand, and never take one from your own store. The recorder palette-quantizes every PNG (`sharp`), so the set stays near 2 MB; `node tools/demo/record.mjs quantize` re-encodes the files already here.

Every row is two files: `<name>.png` (dark) and `<name>-light.png` (light). Pass both to `ThemedImage` (`dark` and `light`). Each shot is 1280px wide at device scale 1 and cropped to one panel; a panel taller than 1200px is cropped from its top. The "drawer" panels are folded on the page; the shot shows them open.

Only the shots a page shows are kept: a shot no page references is deleted, and its entry leaves the recorder's list (`SHOT_PAGES` in `tools/demo/record.mjs`) in the same change. To show another panel, add it to that list, record it, and add its row here.

`tour-overview` has no page of its own: it is the poster and reduced-motion still of the home page's `tour` video, the first screen of Activity (1280×800): `ThemedImage video="tour" dark={tourStill} light={tourStillLight}`.

| Name | What it shows | Page |
| --- | --- | --- |
| `tour-overview` | The first screen of Activity: header, filters, what needs attention, the work chart with its zoom slider, and the vitals row. Poster and reduced-motion still for the `tour` video. | Home (tour video) |
| `activity-attention` | "Needs attention": the short list of things to look at (error loops, sessions near the window, failing tools, failed tests). | Activity, First tour |
| `activity-vitals` | The work-health row of tiles. | Activity |
| `activity-work` | "Work per day": commits per day by project, with errors per 100 calls on a track under the bars and the zoom slider under both. | Activity |
| `activity-calendar` | "Activity calendar": the weeks since recording started, at least 13, as a grid of day cells, the key with each step's numbers, and the month and weekday labels. The demo store holds 75 days over 11 weeks, so the grid shows 13 weeks, the first two with no cells, and the key says where recording starts. | Activity |
| `cost-overview` | The heading, the filters and the plan gauge. | Cost |
| `cost-spend` | "Estimated cost per day", stacked by project, with the 7-day average and the zoom slider under the day labels. | Cost |
| `cost-projects` | "Project spend and change": trend, spend, change, cost per commit and cache hit per project. | Cost |
| `cost-flow` | "Where the cost goes": estimated cost from project to model to token kind, each band as wide as its cost, with nothing read and the data table closed. | Cost |
| `cost-highlights` | "What stands out": the insight cards. | Cost |
| `cost-models` | "Models and effort": spend by model and effort level. | Cost, Spend less |
| `cost-tokens` | "Tokens and cache" drawer, open: each kind's share of tokens beside its share of cost. | Cost |
| `context-tips` | "Tips": the strip of short items that say what to change. | Context, First tour |
| `context-starting` | "Starting context": what a session begins with, per project. | Context, Keep context lean |
| `context-growth` | "Growth": context size as a session goes on. | Context |
| `context-pressure` | "Window pressure": how close sessions get to the window. | Context |
| `context-grids` | "Window of a typical session": small window grids for the busiest projects. | Context |
| `context-fills` | "What fills context": by tool and by MCP server. | Context |
| `context-cost` | "Cost": what context costs, with the cache chart (bars, cache breaks and cache-hit ratio) and its zoom slider under the date labels. | Context |
| `errors-summary` | The summary figures at the top. | Errors |
| `errors-chart` | "Errors by type": the error rate line over stacked failed calls per day, with the zoom slider under the date labels. | Errors |
| `errors-types` | "Error types": the table of types, counts and change. | Errors |
| `errors-detail` | "Where to start": error types with a ready-made fix, and the fastest rising. | Errors, First tour, Kill repeated tool failures |
| `limits-windows` | Claude Code and Codex weekly and 5-hour windows with reading ages, forecasts, remaining usage and reset times. | Limits, First tour, Stop hitting plan limits |
| `limits-history` | "Past windows": a strip of bars per limit, with its average left unused and its hits. | Limits |
| `insights-vitals` | Activity's Judgments view (the name is from when it was the Insights page): the outcomes-at-a-glance row. | Judgments |
| `insights-outcomes` | "Outcomes", model-judged. | Judgments, First tour |
| `insights-friction` | "Friction categories", model-judged. | Judgments |
| `insights-log` | "Analysed sessions": the log, first 1200px. | Judgments |
| `project-layout` | The whole page in two columns, cropped to its first 1500px. | Project, First tour |
| `project-activity` | "Activity": eight figures of the project's activity. | Project |
| `project-cost` | "Cost": change, models, and token share beside cost share. | Project |
| `project-sessions` | "Sessions". | Project |
| `project-quadrant` | "Sessions by cost and tool calls": a dot per session, filled for a commit, with the dashed median lines, the corner names and the count per quadrant. | Project |
| `project-errors` | "Errors". | Project |
| `project-context` | "Context". | Project |
| `project-insights` | "Session judgments". | Project |
| `project-limits` | "Plan limits". | Project |
| `session-spans` | The session sheet's "Tool calls by thread" section, 599px wide (the sheet's width, not 1280): the hint, key line and notes, then one lane per thread (main thread, three subagents, "Subagents, not told apart") with filled bars, a hollow red failed test run, a squeezed break, rings for calls with no result and a pointed end at the right edge. | Sheets |
| `live-rail` | The active session list with two possible approval waits above the working group. | Live, First tour |
| `live-stream` | One session's stream: prompt, reply, tool calls, a subagent lane and a failed `npm test`. | Live |
| `live-strip` | The expanded session status with an inferred approval wait, figures, context meter and activity pulse. | Live |
| `live-wall` | Wall tiles grouped by state with possible approval waits first. | Live |
| `everywhere-palette` | The command palette, searching `atlas`: a project, its page and its sessions. | Command palette |
| `everywhere-context-menu` | The right-click menu on a project row in Activity's Projects tab. | Context menu |

All project names are the demo store's (`atlas-api`, `pixel-studio`, `ledger-web`, `infra-scripts`, `docs-site`), from `tools/demo/seed.py`.
