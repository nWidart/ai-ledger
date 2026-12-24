## Why

More than half of the failed tool calls on Errors are not failures. A shell call's exit code is the exit code of its last step, so a search that finds nothing, a failing test or a stopped dev server counts like a broken command. In one 30-day sample of 4,863 errors, these rules moved 53% into expected results. The error rate fell from 2.61% to 1.22%, and the real failures became visible.

## What Changes

- Classify a failed shell call by the step that set its exit code, before the rules that search its output for words such as "No such file".
- Widen **grep/rg found nothing** to every call that ends in a read-only step with exit code 1, and rename it **Search or lookup found nothing**. A wrong path in such a step counts here too.
- Widen **Tests / build / lint failed** to more check tools, and to scripts that exit with a check's saved result.
- Add two types: **Stopped by a signal** and **CI checks still pending**.
- Count these four types as noise, beside harness failures and user rejections.
- Turn **Hide noise and muted** on by default, and say in the summary how many errors it hides. A link to a noise type still opens it.

## Capabilities

### New Capabilities

### Modified Capabilities

- `errors-dashboard`: which types are always noise, how a shell call's type follows its last step, the toggle's default and the hidden count.
- `context-menu`: no mute item for any always-noise type.
- `project-page`: the errors block says that it leaves expected results out.

## Impact

- `src/ai_ledger/categorize.py` (rules and a shell statement splitter) and `metrics.py` (payload flag, briefing).
- `web/src/pages/errors/`, `web/src/pages/project/project.ts` and `web/src/components/menu/items.ts`.
- Past errors keep their old type until the user stops the app and runs `uv run ai-ledger rebuild`.
- The `category` label values of `ai_ledger_tool_errors_total` change. The total does not.
- README, docs site, changelog and page-test fixtures.
