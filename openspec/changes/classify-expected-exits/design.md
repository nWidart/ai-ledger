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

**A lookup is exit code 1 from a last statement made only of read-only commands.** The read-only list is an allowlist (`rg`, `ls`, `cat`, `test`, `git log`, `sed` without `-i` and so on). An unknown command is not a lookup. Commands under `set -e` are left out, because any step can end them. Exit code 2 stays an error: it is a bad pattern or option. `rg` also exits with 2 for a wrong path, so those calls keep the type "File or directory not found".

**One type for "nothing found" and "wrong path".** Both are cheap and both are noise. Keeping the id `search_empty` keeps its stored marks. The alternative, a separate wrong-path type, adds a noise type that asks for no different action.

**A check verdict needs the check to set the exit code.** The last statement runs a check, or it is `exit $var` and an earlier statement runs one. The missing tools (`xcodebuild`, `gradlew`, `swift test`, `openspec validate`, a project's own check scripts) go in a separate list that only types errors, so the test pass rates do not move. A check that did not run to its end gives no verdict: exit code 126, 127 or 137, a timeout, a failed `cd`, or a script the shell gave up on. The current, looser `tests` rule stays in its place as the fallback.

**Leave exit codes 137 and 129 out of "stopped".** 137 is a forced kill, which can also mean the machine ran out of memory. 129 is git's code for a wrong option: three of the four sampled calls with it were git usage errors. Codes 130, 143, 144 and Codex's -1 are stops, and so is an output that ends with `^C`, because some servers exit with code 1 then.

**Mark noise on the rule.** `noise=True` in `RULES` goes out with each category in the payload. The page and the briefing read it, and the three hard-coded lists go. The menu needs no list: the page lends it no mute for an always-noise type.

**A link to a noise type shows noise.** The tool sheet, the palette, the error type menu and old bookmarks link to a type by its id. With noise hidden, the page would close such a type at once. The page reads this from the URL in one place, so no link needs to know which types are noise.

**Hide noise by default without breaking links.** `noise=0` still hides. An absent key now hides too, and `noise=1`, which the URL parser already accepts, shows everything. The saved view stored `noise: false` for everyone who never touched the toggle, so it cannot be told from a choice. The page reads a new key, `showNoise`, and ignores the old one.

## Risks / Trade-offs

- [A real failure is filed as noise] → Allowlist only, exit code 1 only, nothing under `set -e`; the summary states the hidden count and links to it.
- [The rate drops on upgrade and looks like an improvement] → The changelog says why, and a rebuild recalculates past days with the same rules.
- [Before a rebuild, old errors use old types and new ones use new types] → The changelog and docs name the rebuild step.
- [Failing tests leave the default view] → They stay one click away, and Activity already reports test runs and their results.

## Migration Plan

Ship, then stop the app, run `uv run ai-ledger rebuild` and start it again. To go back, install the previous version and rebuild. No table changes.
