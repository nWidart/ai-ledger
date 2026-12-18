## Why

When choosing a model for the next code review, I want to know what a typical request cost, how long I waited and how often I intervened. Cost already shows spend by model, but high spend can simply mean I used a model more. Activity measures output speed for some sessions. Neither lets me compare the same kind of work side by side.

## What Changes

- Add Models at `/models` in Review after Cost. Open Compare on estimated cost versus observed elapsed time, with one dot per model and a sortable table underneath. Offer single-metric charts including cost per task.
- Count one user request as a task. Include attributable helper work and disclose mixed models, incomplete pricing and gaps in timing. Offer session summaries and cost per successful commit.
- Add Head to head for two models or effort settings and Trends for daily changes in performance and usage. Reuse shared filters and optional local workload labels. Let users inspect contributing sessions.
- Keep comparisons local and descriptive. Different task mixes can change rankings. External intelligence benchmarks, quality scores, automatic task classification and model recommendations are outside this change.

## Capabilities

### New Capabilities

- `models-dashboard` — Compare model costs, time, usage and friction with sample sizes and session evidence.

### Modified Capabilities

- `dashboard-app` — Serve Models, include it in navigation and apply shared filters and docs links.
- `command-palette` — Open Models with `>models`.
- `documentation-site` — Add Models to the page reference.

## Impact

Add a local aggregate API and a scoped session lookup, DuckDB queries over derived records, a web page and synthetic fixtures. Reuse pricing, workload matching, charts and session sheets. No new service, external requests, schema migration or rebuild expected. Update README, site and Unreleased notes when implementing.
