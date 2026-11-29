# Design

## 1. Reuse the Live entry

`live.sessions()` selects its rows (active in the last 10 minutes, in scope) and hands them to `entries()`, which builds title, state and figures. `by_id()` selects the named sessions instead and calls the same `entries()` with text off. The state logic, the `Lines` cache and the serialization stay one code path. Order: newest line first, as `/api/live`.

Cost per poll: the same queries `/api/live` runs for the same sessions (sessions row, newest line keys, figures, titles, closed, forked), each bounded by the id list, plus one for `parent_session`. Line text is read only for lines the `Lines` cache does not hold, so a steady poll reads the text of new lines only.

## 2. `parent_session`

What the store has:

- `spawns` keeps one row per delegation call: the calling session, the call's `title` (as `description`), `start_ts`, and `provider` and `model` from the input's `target`. `target` names the provider and model, not the child.
- The call's result (`mcpMeta.structuredContent`) names T3 Code's `taskId`, `childThreadId` and `childRunId`. No child session id and no working directory.
- The child's transcript never names the T3 thread. Its first line is a `custom-title` line that T3 Code writes with the call's `title`. Its first prompt ends with the call's `task`, after a T3 Code prefix.

Rule: a session's parent is the session of the delegation call that T3 Code answered with a task status (`spawns.status`; a call declined before dispatch has none) and whose `description` equals the session's custom title (first 300 characters), when the session started 0 to 60 seconds after the call. Both sides must be unique: a session with two such calls, or a call with two such sessions, gives `null`. The rule is a query over `spawns`, `session_titles` and `sessions` at request time, so it holds whichever of the two files is ingested first, and needs no schema change.

On the real store (2026-11-29): 747 Claude Code delegation calls; 741 tie to exactly one session, none to two. The 6 left started no child that the store holds. The child started 0.8 to 13.6 seconds after the call.

Limits:

- Codex, Grok and other T3 Code providers write no custom title, so their delegated sessions get `null`.
- A child renamed by the user loses its tie: `session_titles` keeps the newest custom title.
- The Live Tree's rule ("matches no session by time or folder", `add-live-tree`) stays: the Tree still names no child session. This endpoint ties by T3 Code's own title line, checked by time and uniqueness, and gives `null` when either is in doubt.

An exact tie needs data the store does not have: the child's session id in the delegate result, or the T3 thread id in the child's transcript.

## 3. Ids

Every source writes UUID session ids. An id is 1 to 128 of `[0-9A-Za-z_-]`; anything else is 400, an empty item between commas included, as is a list of more than 200. Duplicates count once. Only an absent or blank `sessions` gives the empty list.

## 4. Memory

`Lines.fetch` reads at most 500 keys per query. A batch that still runs DuckDB past its 512 MB limit, as large lines can, is read again in two halves, down to one key.
