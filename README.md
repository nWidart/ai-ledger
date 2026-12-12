# AI Ledger

**See what Claude Code, Codex and Grok did, what it cost, and where they got stuck.**

AI Ledger reads your Claude Code, Codex and Grok CLI transcripts and turns them into local dashboards: Live, Limits, Activity, Cost, Context and Errors. Your agents delete old transcripts; AI Ledger keeps every line.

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

**Live** counts sessions waiting for you. On a phone, the latest matching event sits below the session name. Tap the name to see the model, context and activity pulse.

**Limits** shows whether your account-wide usage is measured or estimated and how old the reading is. Each window pairs the remaining allowance with its reset time.

Activity shows the work trend first. Select **By project** to split the bars, or choose a day to inspect its sessions. Below the chart, follow the first finding or expand the others. **Judgments** shows how Claude Code’s `/insights` rated sessions and how many stored transcripts it covered.

Select **Project overview** beside a project to compare periods, or open **Context** to review the sessions behind its first recommendation.

On [Cost](https://nwidart.github.io/ai-ledger/pages/cost/#explain-this-change), select **Explain this change** beside the estimate to see which projects raised or lowered it. Expand a project to inspect sessions from either period. The daily chart starts with the total and lets you break it down by project, model or agent.

For an optional [return briefing](https://nwidart.github.io/ai-ledger/concepts/how-it-works/#since-your-last-visit), open the status beside **Refresh** and select **Since your last visit**. The first visit saves a baseline in this browser. On return, you’ll see links for more sessions waiting for you, repeated failures, new limit warnings or a substantial change in estimated 24-hour cost. If nothing qualifies, the briefing stays hidden.

On **Errors**, start with the suggested fix that cost the most retry time. **View incidents** opens the affected failures. After marking a fix, use **Did the fix help?** to compare equal periods before and after it. Check call volume, error rate, repeated incidents and time lost. The comparison flags small samples and cannot establish cause. **Break down by type** adds the type layers to the chart.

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
