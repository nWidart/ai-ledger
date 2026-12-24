## ADDED Requirements

### Requirement: Classify a shell failure by its last step
The type of a failed shell call SHALL follow the statement that set its exit code. Messages from the harness, such as a blocked command, SHALL come first. The words in the output SHALL decide only when the last statement does not.

#### Scenario: A missing file before a failed test
- **WHEN** `cat missing.md; npm test` fails because a test fails
- **THEN** its type is "Tests / build / lint failed", not "File or directory not found"

#### Scenario: Quoted separators
- **WHEN** the last statement is `rg 'a; b && c' src`
- **THEN** the quoted text does not split it, and the call is a search

### Requirement: Recognize a lookup that found nothing
A shell call SHALL have the type "Search or lookup found nothing" when it exits with code 1 and its last statement holds only read-only commands. A wrong path in that statement SHALL count here. A command that may write, a command the app does not know, exit code 2 and a command under `set -e` SHALL NOT.

#### Scenario: A search at the end
- **WHEN** `git status; sed -n 1,40p a.ts; rg -n 'needle' src` exits with code 1
- **THEN** its type is "Search or lookup found nothing"

#### Scenario: A wrong path
- **WHEN** `ls src/missing` exits with code 1
- **THEN** its type is "Search or lookup found nothing"

#### Scenario: A write at the end
- **WHEN** `rg -n old src; sed -i '' s/old/new/ a.ts` exits with code 1
- **THEN** it has another type

#### Scenario: A bad pattern
- **WHEN** `rg '(' src` exits with code 2
- **THEN** it has another type

### Requirement: Recognize a failed check
A shell call SHALL have the type "Tests / build / lint failed" when its last statement runs a test, build or lint tool, or exits with the saved result of an earlier one. A check that did not run to its end SHALL NOT: exit code 126, 127 or 137, a timeout, or a failed `cd` before it.

#### Scenario: A saved result
- **WHEN** `cargo test > t.log 2>&1; rc=$?; tail t.log; exit $rc` exits with code 101
- **THEN** its type is "Tests / build / lint failed"

#### Scenario: A missing tool
- **WHEN** `pytest` exits with code 127 because it is not installed
- **THEN** its type is "Command not found"

### Requirement: Recognize a stopped command and pending checks
A shell call that ends with exit code 130, 143, 144 or -1, or whose output ends with `^C`, SHALL have the type "Stopped by a signal". `gh pr checks` with exit code 8 SHALL have the type "CI checks still pending". Exit code 137 SHALL NOT count as stopped, because it can mean the machine ran out of memory. Exit code 129 SHALL NOT either, because git uses it for a wrong option.

#### Scenario: A dev server is stopped
- **WHEN** `npx vite --port 5382` ends with exit code 143
- **THEN** its type is "Stopped by a signal"

#### Scenario: Out of memory
- **WHEN** `cargo build` ends with exit code 137
- **THEN** its type is not "Stopped by a signal"

### Requirement: Hide noise by default
"Hide noise and muted" SHALL be on unless the URL or the saved view turns it off. The URL key `noise=1` SHALL turn it off, and `noise=0` SHALL keep it on. A view saved by an older version SHALL open with it on.

#### Scenario: First visit
- **WHEN** the user opens `/errors` with no saved view
- **THEN** the toggle is on, and the rate, chart and types leave noise out

#### Scenario: Show everything
- **WHEN** the user turns the toggle off
- **THEN** the URL holds `noise=1`, and the next visit opens with the toggle off

#### Scenario: A view saved before the upgrade
- **WHEN** the saved view comes from a version where the toggle was off by default
- **THEN** the page opens with the toggle on

### Requirement: Open a linked noise type
A URL that names a noise or muted type, or an example of one, and has no `noise` key SHALL open the type with "Hide noise and muted" off. With `noise=0`, the toggle SHALL stay on.

#### Scenario: A link to failed tests
- **WHEN** the user follows a link to `/errors?cat=tests`
- **THEN** the type opens, the toggle is off, and the URL holds `noise=1`

#### Scenario: Hide it again
- **WHEN** the user turns the toggle on while `tests` is open
- **THEN** the type closes and the toggle stays on

### Requirement: Say how many errors are hidden
While "Hide noise and muted" is on and hides errors, the summary SHALL state how many it hides in the view and offer a button that shows them.

#### Scenario: Hidden errors
- **WHEN** the view has 100 failed tool calls and 57 of them are noise or muted
- **THEN** the lede counts 43, and the summary says 57 expected or muted errors are hidden, with a button that turns the toggle off

#### Scenario: Nothing hidden
- **WHEN** the view has no noise and no muted type
- **THEN** the summary shows no such line

## MODIFIED Requirements

### Requirement: Keep the fixed noise types out of muting
The always-noise types SHALL be `infra`, `user_denied`, `search_empty`, `tests`, `stopped` and `checks_pending`. Their detail SHALL show no mute button. It SHALL say that the type is always noise instead.

#### Scenario: A fixed noise type
- **WHEN** the user opens `infra`
- **THEN** the detail shows no mute button and says the type is always noise

### Requirement: Count muted types as noise
A muted type SHALL count as noise, with the always-noise types. The toggle in the type table's toolbar SHALL read "Hide noise and muted", keep its `fNoise` id and `noise` URL key, and have a toggletip that says what it leaves out. Wherever it leaves noise out, it SHALL leave muted types out: the error rate, the chart, the type table, the comparison with the period before and the uncategorized share.

#### Scenario: Toggle on
- **WHEN** `git` is muted and the page shows 6 failed tool calls, 2 of them `git`, and the user turns "Hide noise and muted" on
- **THEN** the page shows 4 failed tool calls, and the table has no `git` row

#### Scenario: Toggle off
- **WHEN** `git` is muted and "Hide noise and muted" is off
- **THEN** the `git` row shows with a "Muted" chip, dimmed, and its errors count in the rate

### Requirement: Mute an error type
The Errors page SHALL let the user mute an error type they expect, and unmute it, for all projects. The type detail SHALL show a button "Mute this type", or "Unmute" for a muted type, and a sentence saying that muted types count as noise and that "Hide noise and muted" leaves them out of the rate. A mute SHALL show at once and be stored, and a muted type's table row SHALL carry a "Muted" chip.

#### Scenario: Mute a type
- **WHEN** the user turns "Hide noise and muted" off and selects "Mute this type" on `git`
- **THEN** the button reads "Unmute" at once, the type's row shows a "Muted" chip, and the store keeps the type muted
