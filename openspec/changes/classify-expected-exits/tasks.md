## 1. Classify by the last step

- [ ] 1.1 Add the statement splitter to `categorize.py`; verify with one table test over quotes, heredocs, comments, `$(…)`, subshells, pipes and `&&`.
- [ ] 1.2 Add the lookup, check, stopped and pending rules after the harness rules and before the output rules, and extend the check tools; verify with cases added to `RulesTest`, including `set -e`, exit code 2, exit code 137 and a check followed by a lookup.
- [ ] 1.3 Update the existing expectations that change (`chained`, `no_file`, `exit_other`); verify `uv run pytest` and `uv run ruff check` pass.
- [ ] 1.4 Rebuild a copy of the live store and compare types before and after; verify about 57% of the last 30 days' errors are noise, and read 40 random ones for real failures.

## 2. One owner for noise

- [ ] 2.1 Add `noise` to the rules and to the errors payload, use it in the briefing and regenerate the page fixtures; verify the briefing test covers a new noise type.
- [ ] 2.2 Read the flag in the Errors page and the context menu, and remove `NOISE` and `FIXED_NOISE`; verify `cd web && npm run check` passes.

## 3. Hide noise by default

- [ ] 3.1 Turn the default on, accept `noise=1` for off and move the saved view to `showNoise`; verify view tests cover an absent key, `noise=0`, `noise=1` and an old saved view.
- [ ] 3.2 Show the hidden count in the summary with a button that shows them; verify with a page test.
- [ ] 3.3 Make the Project page's errors block and its links follow the new default and say so; verify its figures equal the Errors page's.

## 4. Documentation and integration

- [ ] 4.1 Update the README, the changelog with the rebuild step, and the docs site (Errors page, Kill repeated tool failures, glossary); verify `cd site && npm run check` passes.
- [ ] 4.2 Run `openspec validate --specs --strict` and `npm --prefix tools/demo test`; verify both pass.

## Workflow follow-up

- Archive the change after its review.
- After the release, stop the app, run `uv run ai-ledger rebuild` and start it again.
