## Context

`categorize(err, tool, cmd)` returns the first matching entry of `RULES`. Most rules search the recorded output, so one missing file in a ten-step command makes the call "File or directory not found", whatever set the exit code. The always-noise types are named three times: `NOISE` in `model.ts`, `FIXED_NOISE` in `items.ts` and a literal in `metrics.briefing`.

## Goals / Non-Goals

**Goals:**
- One place decides a type and whether it is noise: `RULES`.
- Same types for Claude Code, Codex and Grok, through `SHELL_TOOLS`.

**Non-Goals:**
- Changing `is_error`, incidents, test pass rates or the error totals on other pages.
- Changing what agents see. A hook that rewrites exit codes was rejected: agents recover on their next call from about 95% of these errors, so it adds risk to every command for little gain.

## Decisions

**Split a command into statements with a small scanner.** It respects quotes, heredocs, comments, `$(…)` and subshells, splits statements at `;`, `&` and newlines, and joins `&&`, `||` and `|` into one statement. `SEGMENT_SPLIT` cuts inside quotes, which is harmless for `runs_tests` but would pick the wrong last step here. The standard library's `shlex` was tried: it could not parse 40 of the sampled commands and chose another last statement in 428.

**A lookup is exit code 1 from a last statement made only of read-only commands.** The read-only list is an allowlist (`rg`, `ls`, `cat`, `test`, `git log`, `sed` without `-i` and so on). An unknown command is not a lookup. Commands under `set -e` are left out, because any step can end them. Exit code 2 stays an error: it is a bad pattern or option.

**One type for "nothing found" and "wrong path".** Both are cheap and both are noise. Keeping the id `search_empty` keeps its stored marks. The alternative, a separate wrong-path type, adds a noise type that asks for no different action.

**A check verdict needs the check to set the exit code.** The last statement runs a check, or it is `exit $var` and an earlier statement runs one. `TEST_TOOLS` and `TEST_RUNNERS` gain the missing tools (`xcodebuild`, `gradlew`, `swift test`, `openspec validate`, Playwright configs). The current, looser `tests` rule stays in its place as the fallback.

**Leave exit code 137 out of "stopped".** It is a forced kill, which can also mean the machine ran out of memory. Codes 129, 130, 143, 144 and Codex's -1 are stops.

**Mark noise on the rule.** `noise=True` in `RULES` goes out with each category in the payload. The page, the menu and the briefing read it, and the three hard-coded lists go.

**Hide noise by default without breaking links.** `noise=0` still hides. An absent key now hides too, and `noise=1`, which the URL parser already accepts, shows everything. The saved view stored `noise: false` for everyone who never touched the toggle, so it cannot be told from a choice. The page reads a new key, `showNoise`, and ignores the old one.

## Risks / Trade-offs

- [A real failure is filed as noise] → Allowlist only, exit code 1 only, nothing under `set -e`; the summary states the hidden count and links to it.
- [The rate drops on upgrade and looks like an improvement] → The changelog says why, and a rebuild recalculates past days with the same rules.
- [Before a rebuild, old errors use old types and new ones use new types] → The changelog and docs name the rebuild step.
- [Failing tests leave the default view] → They stay one click away, and Activity already reports test runs and their results.

## Migration Plan

Ship, then stop the app, run `uv run ai-ledger rebuild` and start it again. To go back, install the previous version and rebuild. No table changes.
