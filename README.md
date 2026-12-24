# AI Ledger

**See what Claude Code, Codex and Grok did, what it cost, and where they got stuck.**

AI Ledger reads your Claude Code, Codex and Grok CLI transcripts and turns them into local dashboards: Live, Limits, Activity, Cost, Models, Context and Errors. Your agents delete old transcripts; AI Ledger keeps every line.

<picture><source media="(prefers-color-scheme: light)" srcset="https://raw.githubusercontent.com/nWidart/ai-ledger/main/docs/tour-light.gif"><img src="https://raw.githubusercontent.com/nWidart/ai-ledger/main/docs/tour.gif" alt="Tour of the pages"></picture>

## Install

AI Ledger needs [uv](https://docs.astral.sh/uv/getting-started/installation/) and runs on macOS and Linux.

```bash
uv tool install ai-ledger
```

To try it without installing, run `uvx ai-ledger` instead. To upgrade later, including new model prices, run `uv tool upgrade ai-ledger`.

## First run

```bash
ai-ledger
```

The app serves on `http://127.0.0.1:8765/` and opens it in your browser. The first start reads every transcript in `~/.claude/projects`, `~/.codex` and `~/.grok`, about 5 minutes for a month of heavy use. The page fills in as it goes. After that, the app reads new lines every 60 seconds while it runs.

Your data stays on your machine. The store keeps every transcript line, **including any secrets** that appeared in a session, so do not share it. See [Privacy and security](https://nwidart.github.io/ai-ledger/concepts/privacy-security/).

## Reviewing your work

- **Live** counts sessions waiting for you. On a phone, tap the session name above the latest event for model, context and activity details.
- **Limits** pairs the forecast with the age and source of each account-wide reading. Check what remains and when it resets.
- **Activity** shows the work trend. Select the comparison under the headline to see which projects gained or lost commits. Choose a day to inspect its sessions, or follow a finding below the chart. **Judgments** separates Claude Code’s ratings from transcript coverage.
- **Project overview** beside the project picker compares periods. **Context** opens the sessions behind its first recommendation.
- On [Cost](https://nwidart.github.io/ai-ledger/pages/cost/#explain-this-change), select **Explain this change** to see which projects raised or lowered the estimate. Expand a project to inspect sessions from either period.
- [Models](https://nwidart.github.io/ai-ledger/pages/models/) compares estimated cost and observed time per user request. Follow the dashed line to see the trade-off between time and cost. Click a model in the chart list to hide an outlier or Shift-click to isolate it. Select a model to inspect its sessions, compare medians and p90s across effort settings or isolate one model’s daily trend across date ranges.
- **Errors** suggests the fix with the most retry time at stake. It hides expected results, such as a search that found nothing or a failed test, and says how many. Choose **View incidents** to inspect failures or **Change** to see which types moved the rate. After marking a fix, use **Did the fix help?** to compare equal periods. The comparison flags small samples and cannot establish cause.

To fix recurring tool failures, open a type on **Errors** and choose **Copy agent prompt** next to its instruction line. For all open fixes in one project, choose **Copy project prompt** in the project's **Errors** block. If multiple repositories share the project name, copy one fix at a time.

Each proposed rule links to the matching failures so the agent can check whether the fix would have helped. The prompt leaves out project names and transcript text. Preview it, then paste it into a trusted coding agent in the intended checkout. Keep AI Ledger running so the agent can open the links or read each failure's project, tool, agent and recorded text as JSON.

For an optional [return briefing](https://nwidart.github.io/ai-ledger/concepts/how-it-works/#since-your-last-visit), open the status beside **Refresh** and select **Since your last visit**. The first visit saves a baseline in this browser. On return, you’ll see links for more sessions waiting for you, repeated failures, new limit warnings or a substantial change in estimated 24-hour cost. If nothing qualifies, the briefing stays hidden.

## Documentation

Activity and Context flag a session when its peak reaches 80% of its [context window](https://nwidart.github.io/ai-ledger/concepts/windows/). Both use the recorded window first, then the peak model's default. Activity counts test and build runs with a known pass or failure, even when the end time is missing.

The [documentation site](https://nwidart.github.io/ai-ledger/) covers everything else:

- [Install and first run](https://nwidart.github.io/ai-ledger/start/install/) and a [15-minute first tour](https://nwidart.github.io/ai-ledger/start/first-tour/) of the pages
- What each page shows: [Live](https://nwidart.github.io/ai-ledger/pages/live/), [Limits](https://nwidart.github.io/ai-ledger/pages/limits/), [Activity](https://nwidart.github.io/ai-ledger/pages/activity/), [Cost](https://nwidart.github.io/ai-ledger/pages/cost/), [Context](https://nwidart.github.io/ai-ledger/pages/context/), [Errors](https://nwidart.github.io/ai-ledger/pages/errors/)
- [Command-line options](https://nwidart.github.io/ai-ledger/reference/cli/) and [configuration](https://nwidart.github.io/ai-ledger/reference/configuration/), such as your own model or plan prices
- [Prometheus metrics and the Grafana dashboard](https://nwidart.github.io/ai-ledger/reference/metrics/)
- [Troubleshooting](https://nwidart.github.io/ai-ledger/reference/troubleshooting/)

## Contributing

See [CONTRIBUTING.md](https://github.com/nWidart/ai-ledger/blob/main/CONTRIBUTING.md).

## License

[MIT](https://github.com/nWidart/ai-ledger/blob/main/LICENSE)
