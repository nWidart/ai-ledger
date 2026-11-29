# Proposal

## Why

agent-top, a local TUI, shows CPU and memory per coding-agent process. It maps each `claude` process to its session id through `~/.claude/sessions/<pid>.json` and wants ai-ledger's figures for those sessions every 2 seconds. `/api/live` lists only sessions with a line in the last 10 minutes, so an idle agent whose process still runs drops out. agent-top also nests delegated agents under the agent that delegated to them, which needs the delegating session.

## What Changes

- New `GET /api/agents?sessions=<id>,<id>,…`: `{now, sessions}`, each entry the same object `/api/live` gives for that session, plus `parent_session`. Every named session the store knows is returned, whatever its age, project or automated status; unknown ids are left out. No `sessions` parameter, or an empty one, gives an empty list.
- At most 200 ids; more, or an id that is not 1 to 128 letters, digits, `-` or `_`, gets 400.
- `parent_session`: the session whose `mcp__t3-code__delegate_task` call started this one, or `null` (see `design.md`).
- The endpoint never sends text: titles come from the agent or a custom title only, as `/api/live` without `text=1`.
- Live reads stored lines by key in batches of 500. One query over thousands of keys ran DuckDB past its 512 MB limit, which a first `/api/agents` poll of about 20 older sessions hit.

## Capabilities

### Modified Capabilities

- `live-sessions`: the entries of named sessions on request, whatever their age, with the delegating session.

## Impact

- `src/ai_ledger/live.py`: `sessions()` builds its entries through a new `entries()`, which `by_id()` reuses; `parents()` ties a delegated session to its call; `Lines.fetch` batches.
- `src/ai_ledger/app.py`: the route, behind the existing Host and same-site checks.
- No schema change, no rebuild, no web change. `README.md` is unchanged: it links to the docs site, whose CLI reference lists the route.
