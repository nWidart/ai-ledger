## Context

Errors already has a rule catalog and a ranking for open fixes. Project uses the same payload. Both pages truncate their visible lists.

## Goals / Non-Goals

Make it possible to review and copy a focused task for a coding agent. Keep file edits in the user's agent and fix tracking in AI Ledger separate.

## Decisions

- Share the open-fix predicate and ranking before either page truncates the results. Follow the range used by Where to start, including its source, noise and subagent filters. Require a selected project for a group.
- Build the prompt from the selected project, source and curated categories only. Give the agent the actual rules and ask it to adapt them to the project, verify placeholders and report skipped changes. Exclude example data because it can contain secrets.
- Render the same text for preview and clipboard. A denied copy leaves the prompt available to select by hand.

## Risks / Trade-offs

Some rules describe a personal environment or an agent-specific tool. Ask the agent to check applicability and avoid global edits. Existing fix markers apply across projects, so keep single-rule copy available even after marking.
