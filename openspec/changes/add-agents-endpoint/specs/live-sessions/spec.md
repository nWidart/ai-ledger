# Spec Delta

## ADDED Requirements

### Requirement: Give named sessions whatever their age
`GET /api/agents?sessions=<id>,…` SHALL return `now` and, for each named session the store knows, the entry the active list gives that session, whatever its age, project or automated status, newest line first. Each entry SHALL add `parent_session`. An unknown id SHALL be left out. No ids SHALL give an empty list. More than 200 ids, or an id that is not 1 to 128 letters, digits, `-` or `_`, SHALL get 400. The answer SHALL hold no prompt, reply or tool output, and no title made from a prompt.

#### Scenario: Known, unknown and old sessions
- **WHEN** agent-top asks for an active session, an unknown id and a session idle for three hours
- **THEN** the answer holds the two known sessions, the active one with the same fields as its `/api/live` entry, and the idle one in state idle

#### Scenario: No ids
- **WHEN** a request names no session
- **THEN** the answer holds `now` and an empty list

#### Scenario: Too many or malformed ids
- **WHEN** a request names 201 sessions, an id with a quote, or an empty item (`s1,,s2`, `s1,`)
- **THEN** it gets 400

#### Scenario: Prompt text
- **WHEN** a named session has no agent or custom title, only a first prompt
- **THEN** its entry's title is none, and the answer holds no part of the prompt

### Requirement: Name the delegating session
A session's `parent_session` SHALL be the session whose `mcp__t3-code__delegate_task` call started it: T3 Code answered the call with a task status, the call's title equals the session's custom title, and the session started within 60 seconds after the call. When no call or more than one call matches, or the matching call matches another session too, `parent_session` SHALL be none.

#### Scenario: Delegated session
- **WHEN** a session titled "build it" starts 4 seconds after a delegation call titled "build it"
- **THEN** its `parent_session` is the session that made the call

#### Scenario: Two calls with one title
- **WHEN** a session titled "review" starts after two delegation calls titled "review"
- **THEN** its `parent_session` is none

#### Scenario: Declined call
- **WHEN** a delegation call titled "deploy" is declined before dispatch, and a session titled "deploy" starts 6 seconds later
- **THEN** its `parent_session` is none

#### Scenario: Started too late
- **WHEN** a session with a delegation call's title starts 90 seconds after the call
- **THEN** its `parent_session` is none
