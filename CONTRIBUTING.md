# Contributing to AI Ledger

## Setup

You need [uv](https://docs.astral.sh/uv/) and Node.

```bash
uv sync                                    # Python 3.14 and dependencies
cd web && npm ci && npm run build         # build the frontend once; the app serves it from src/ai_ledger/web/
```

Without the build, the app answers 503 and the Python tests fail.

If you use [mise](https://mise.jdx.dev/), `mise.toml` installs uv and Node and wraps these commands as tasks. Run `mise run setup` for the steps above and `mise tasks` to list the rest. `serve`, `test` and `fixtures` rebuild the frontend first when `web/src` has changed. Extra arguments go to the task's last command, as in `mise run serve --db <copy> --port 8766`.

Never run the app against your live store while you develop. Copy the store and point the app at the copy:

```bash
uv run ai-ledger --db <copy> --port 8766
cd web && npm run dev                      # http://127.0.0.1:5173, /api proxied to the app
```

The store holds full transcript content, including secrets. Never commit, print or paste it.

## Checks

Run these before you commit:

```bash
uv run ruff check                          # lint Python
uv run pytest                              # Python tests, in parallel across cores
cd web && npm run check                    # typecheck, lint, test and build
openspec validate --specs --strict         # after a change under openspec/specs/
```

Do not commit the build in `src/ai_ledger/web/`. Git ignores it, and CI builds it for the tests and the package. Rebuild with `npm run build` in `web/` after a `web/src` change if you run the app or the Python tests.

After a payload change, regenerate the page-test fixtures in `web/src/__fixtures__/`:

```bash
uv run python -m unittest tests.test_web_fixtures
```

After a parser or `categorize.py` change, run `uv run ai-ledger rebuild` (with the app stopped) to regenerate the derived tables.

## Web app

### Data

The web app fetches through TanStack Query.

- Each endpoint has one options factory in `web/src/queries.ts`: its key, URL and payload type.
- Pages read the factories through `useApi` in `web/src/useApi.ts`.
- Data refetches only when an ingest stores something or Refresh runs. The status poll and Live's recheck are the only requests on a timer.
- `npm run dev` shows the TanStack Query devtools as a button in the bottom-left corner. The built app ships none.

### Routing

TanStack Router owns the URL. The page is the path and the view is the query string, for example `/usage?project=foo&range=30`.

- The routes are in `web/src/router.tsx`, one per page. Each route loads its page's code and starts its main query.
- Pages read the view with `useView` and `useSearchOf`, and change it with `setSearch`, all in `web/src/url.ts`.
- The `search.ts` file beside each page types that page's own keys.
- A link in the earlier hash form (`/usage#project=foo`) redirects to the query string. Keep that redirect.
- `npm run dev` also shows the Router devtools.

### Tests

- Tests render through `renderApp` from `web/src/testing.tsx`, which gives each test its own query client and router.
- A test of the whole app, routes included, renders through `renderRouter`.

### Browser checks

After setup, run the Chromium checks from the repository root. They run locally, outside CI.

```bash
npm --prefix tools/demo ci
cd tools/demo
npx playwright install chromium --only-shell
npm test
```

Playwright Test starts one temporary synthetic store on a free port of `127.0.0.1` and removes it when the run ends. You can leave the app and any demo server running. The tests serve IBM Plex Sans from the pinned npm package. Set `CHROMIUM` to use a specific executable.

Rebuild the frontend after changing it. With mise, `mise run browser:test` rebuilds it as needed, installs the demo dependencies and runs the checks. Install Chromium once as shown above.

From `tools/demo`, select a file or filter by test name. The chart checks use fresh browser contexts and can save screenshots with `SHOTS`.

```bash
npm test -- --list
npm test -- firstscreen livefit sticky typefit
npm test -- chartfit -g 'cost|context'
SHOTS=/tmp/charts npm test -- chartfit -g errors
```

To inspect a test with the project’s Playwright CLI, run `npm run test:debug -- typefit -g 1280`. In another terminal in `tools/demo`, use the session name printed by the runner.

```bash
session=tw-xxxxxx  # replace with the printed name
npm run cli -- attach "$session"
npm run cli -- -s="$session" pause-at typefit.spec.mjs:11
npm run cli -- -s="$session" snapshot
npm run cli -- -s="$session" resume
```

After updating the CLI, run `npm run skills` from `tools/demo` to refresh both the Agents and Claude skills at the repository root.

## Specs and changes

Page behavior is specified in `openspec/specs/`. Plan each feature as an OpenSpec change in `openspec/changes/`, on its own branch from `main`.

When user-visible behavior changes:

- Update `README.md` or the docs site in `site/`.
- Add the change to the `[Unreleased]` section of `CHANGELOG.md`.

## Demo GIFs

[`tools/demo/`](tools/demo/) records the GIFs in `docs/` from a synthetic store, and the `docs/*.mp4` videos the docs site plays. Recording needs ffmpeg with libx264 for the videos.

## Maintainers

Maintainer notes, including releases, are in [AGENTS.md](AGENTS.md).
