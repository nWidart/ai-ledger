# Tasks

## 1. Endpoint

- [x] 1.1 In `live.py`, move the entry building of `sessions()` into `entries()`, and add `by_id()` that selects the named sessions and reuses it, with no text. Verify: `tests/test_live.py` checks that the entries equal `/api/live`'s, that an unknown id is left out, and that a session idle for hours is returned.
- [x] 1.2 Reject more than 200 ids and malformed ids with `ValueError`; route `GET /api/agents` in `app.py`. Verify: `tests/test_live.py` covers the cap and malformed ids; `tests/test_app.py` covers the route, the empty request, a 400 and the Host check.
- [x] 1.3 Add `parents()` for `parent_session` (`design.md` decision 2). Verify: `tests/test_live.py` covers a tied session, two calls with one title, and a session started too late.
- [x] 1.4 Privacy: the title test asserts that no prompt text reaches `by_id()`.

## 2. Memory

- [x] 2.1 Read stored lines by key in batches of 500 in `Lines.fetch`. Verify: on a copy of the live store, a first poll of 23 sessions answers 200, not a DuckDB out-of-memory error.

## 3. Docs and checks

- [x] 3.1 CHANGELOG, docs site CLI reference.
- [x] 3.2 `uv run ruff check`, `uv run pytest`, `openspec validate --specs --strict`, `cd site && npm run check`. Measure the latency on a copy of the live store.
