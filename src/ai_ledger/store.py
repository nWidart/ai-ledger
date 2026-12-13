"""Local DuckDB store of coding-agent transcripts, one source per agent (SOURCES).

Raw layer: every transcript line, every plan-limit poll and every /insights usage-data file, verbatim and deduplicated, never deleted. Derived
layer: sessions, requests, tool calls, prompts, hooks, plan-limit snapshots and /insights facets, written during ingest and
rebuildable from the raw layer.
"""
import errno
import glob
import json
import os
import subprocess
import sys
import time
import tomllib
from datetime import datetime, timedelta, timezone
from functools import lru_cache
from typing import Callable, NamedTuple

import duckdb

from .categorize import GIT_COMMIT, SHELL_TOOLS, categorize, error_text, runs_tests, summarize_input, text_of

HERE = os.path.dirname(os.path.abspath(__file__))


def data_dir():
    """The per-user folder that holds the store: Application Support on macOS, the XDG data home elsewhere."""
    if sys.platform == "darwin":
        return os.path.expanduser("~/Library/Application Support/ai-ledger")
    return os.path.join(os.environ.get("XDG_DATA_HOME") or os.path.expanduser("~/.local/share"), "ai-ledger")


def checkout_stores(root=os.path.dirname(os.path.dirname(HERE))):
    """The stores a source checkout kept in its data/ folder before the store moved to data_dir(), newest name first.
    None for an installed package: no pyproject.toml naming ai-ledger sits two folders above it."""
    try:
        with open(os.path.join(root, "pyproject.toml"), "rb") as fh:
            name = tomllib.load(fh).get("project", {}).get("name")
    except (OSError, tomllib.TOMLDecodeError):
        return []
    return [os.path.join(root, "data", n) for n in ("ai-ledger.duckdb", "claude.duckdb")] if name == "ai-ledger" else []


DEFAULT_DB = os.path.join(data_dir(), "ai-ledger.duckdb")
EARLIER_DBS = checkout_stores()
DEFAULT_ROOT = os.path.expanduser("~/.claude/projects")
DEFAULT_CODEX = os.path.expanduser("~/.codex")
DEFAULT_GROK = os.path.expanduser("~/.grok")
DEFAULT_USAGE_DATA = os.path.expanduser("~/.claude/usage-data")  # Claude Code's /insights facets and session meta
BUSY = "the app is running and owns the store; use Refresh in the dashboard"

RAW_SCHEMA = """
CREATE TABLE IF NOT EXISTS files (
  path VARCHAR PRIMARY KEY, size BIGINT, read_offset BIGINT, lines BIGINT, seq BIGINT,
  mtime DOUBLE, last_ingest TIMESTAMP, source VARCHAR DEFAULT 'claude');
CREATE TABLE IF NOT EXISTS raw_lines (
  key VARCHAR PRIMARY KEY, file VARCHAR, line_no BIGINT, byte_offset BIGINT, type VARCHAR,
  session_id VARCHAR, uuid VARCHAR, ts VARCHAR, subagent BOOLEAN, parsed BOOLEAN,
  json VARCHAR USING COMPRESSION zstd);
CREATE TABLE IF NOT EXISTS projects_by_cwd (cwd VARCHAR PRIMARY KEY, project VARCHAR);
CREATE TABLE IF NOT EXISTS limit_polls (
  provider VARCHAR, polled_at TIMESTAMP, json VARCHAR, PRIMARY KEY (provider, polled_at));
CREATE TABLE IF NOT EXISTS usage_files (
  path VARCHAR PRIMARY KEY, kind VARCHAR, session_id VARCHAR, size BIGINT, mtime DOUBLE,
  json VARCHAR USING COMPRESSION zstd, ingested_at TIMESTAMP);
-- What the user told the Errors page, one row per error type. Nothing derives it, so it is not in DERIVED: rebuild keeps it.
CREATE TABLE IF NOT EXISTS error_marks (category VARCHAR PRIMARY KEY, fixed_on DATE, muted BOOLEAN DEFAULT false,
  fix_decided BOOLEAN DEFAULT false);
"""

DERIVED = ["sessions", "requests", "tool_calls", "prompts", "hooks", "limit_snapshots", "session_facets", "facet_counts", "session_meta",
           "session_titles", "context_snapshots", "context_parts", "session_runs", "spawns"]
# lane (requests, tool_calls, spawns): the subagent thread that made the row, as Source.lane names it from its file; NULL for
# the main thread. A Claude Code main-file line with isSidechain is subagent work with no lane: it has no file of its own.
DERIVED_SCHEMA = """
CREATE TABLE IF NOT EXISTS sessions (
  session_id VARCHAR PRIMARY KEY, project VARCHAR, cwd VARCHAR, git_branch VARCHAR,
  first_ts TIMESTAMP, last_ts TIMESTAMP, entrypoint VARCHAR, version VARCHAR,
  compactions INTEGER, peak_context BIGINT, peak_model VARCHAR, source VARCHAR DEFAULT 'claude',
  context_window BIGINT, first_compaction_ts TIMESTAMP);
CREATE TABLE IF NOT EXISTS requests (
  message_id VARCHAR PRIMARY KEY, session_id VARCHAR, ts TIMESTAMP, model VARCHAR, effort VARCHAR,
  subagent BOOLEAN, input BIGINT, output BIGINT, thinking BIGINT, cache_read BIGINT,
  cache_5m BIGINT, cache_1h BIGINT, thinking_ms BIGINT, stop_reason VARCHAR, speed VARCHAR, reported_cost DOUBLE,
  context_tokens BIGINT, lane VARCHAR);
CREATE TABLE IF NOT EXISTS tool_calls (
  tool_use_id VARCHAR PRIMARY KEY, session_id VARCHAR, tool VARCHAR, mcp_server VARCHAR,
  skill VARCHAR, input_summary VARCHAR, start_ts TIMESTAMP, end_ts TIMESTAMP, is_error BOOLEAN,
  error VARCHAR, category VARCHAR, followup VARCHAR, subagent BOOLEAN, is_commit BOOLEAN,
  is_test BOOLEAN, test_passed BOOLEAN, result_file VARCHAR, result_seq BIGINT, result_bytes BIGINT, lane VARCHAR);
-- One row per call that starts a subagent (kind 'subagent') or delegates a task (kind 'delegation'). description is the
-- label the agent gave the call, cut to SPAWN_TEXT characters; no prompt or task text. agent: the lane the call started, once
-- a line names it. provider, model and status: a delegation's, as its input or its result states them.
CREATE TABLE IF NOT EXISTS spawns (
  call_id VARCHAR PRIMARY KEY, session_id VARCHAR, kind VARCHAR, lane VARCHAR, tool VARCHAR, description VARCHAR,
  start_ts TIMESTAMP, agent VARCHAR, provider VARCHAR, model VARCHAR, status VARCHAR);
CREATE TABLE IF NOT EXISTS prompts (
  prompt_id VARCHAR PRIMARY KEY, session_id VARCHAR, ts TIMESTAMP, interrupted BOOLEAN);
CREATE TABLE IF NOT EXISTS hooks (
  session_id VARCHAR, ts TIMESTAMP, source VARCHAR, hook VARCHAR, command VARCHAR,
  duration_ms BIGINT, is_error BOOLEAN);
CREATE TABLE IF NOT EXISTS limit_snapshots (
  provider VARCHAR, limit_id VARCHAR, scope VARCHAR, window_minutes INTEGER, resets_at TIMESTAMP,
  observed_at TIMESTAMP, used_percent DOUBLE, plan VARCHAR, reached BOOLEAN,
  PRIMARY KEY (provider, limit_id, scope, resets_at, observed_at));
CREATE TABLE IF NOT EXISTS session_facets (
  session_id VARCHAR PRIMARY KEY, outcome VARCHAR, helpfulness VARCHAR, session_type VARCHAR, underlying_goal VARCHAR,
  brief_summary VARCHAR, friction_detail VARCHAR, primary_success VARCHAR, file_mtime TIMESTAMP);
CREATE TABLE IF NOT EXISTS facet_counts (
  session_id VARCHAR, kind VARCHAR, name VARCHAR, n BIGINT, PRIMARY KEY (session_id, kind, name));
CREATE TABLE IF NOT EXISTS session_meta (
  session_id VARCHAR PRIMARY KEY, project_path VARCHAR, project VARCHAR, start_time TIMESTAMP, duration_minutes INTEGER,
  lines_added BIGINT, lines_removed BIGINT, files_modified INTEGER, git_pushes INTEGER, languages VARCHAR,
  permission_mode VARCHAR, response_p50_s DOUBLE, destructive_commands INTEGER, bash_would_prompt INTEGER);
CREATE TABLE IF NOT EXISTS session_titles (session_id VARCHAR PRIMARY KEY, custom VARCHAR, agent VARCHAR);
-- What /context measured (the contextUsage of a Claude Code system/local_command line): one snapshot per line, keyed by its uuid.
-- context_window is the model's window (raw_max_tokens; `window` is reserved in DuckDB), total the tokens in use.
CREATE TABLE IF NOT EXISTS context_snapshots (
  uuid VARCHAR PRIMARY KEY, session_id VARCHAR, ts TIMESTAMP, project VARCHAR, cwd VARCHAR, version VARCHAR, model VARCHAR,
  context_window BIGINT, total BIGINT);
-- The snapshot's parts in the order /context lists them (seq): kind is category, mcp_tool, memory_file, agent or skill; detail
-- the MCP server, the memory file's type or the source; state the category's kind (used, deferred, buffer, free), else null.
CREATE TABLE IF NOT EXISTS context_parts (
  uuid VARCHAR, seq INTEGER, kind VARCHAR, name VARCHAR, detail VARCHAR, state VARCHAR, tokens BIGINT, PRIMARY KEY (uuid, seq));
-- The running totals of a Claude Code cost-state line, one row per run (a process start, startTime in epoch ms) of a session,
-- each figure the largest any line of the run stated. A session's figures are the sum over its runs. api_ms is totalAPIDuration.
CREATE TABLE IF NOT EXISTS session_runs (
  session_id VARCHAR, start_ms BIGINT, api_ms BIGINT, tool_ms BIGINT, lines_added BIGINT, lines_removed BIGINT,
  PRIMARY KEY (session_id, start_ms));
"""


class StoreBusy(Exception):
    pass


class StoreNotMoved(Exception):
    pass


def move_earlier_store(new, earlier):
    """Move the first store found at an earlier default path to the new one, write-ahead log included. Never replaces a
    store. Raises StoreNotMoved when the earlier store is on another file system, so no empty store is created."""
    for old in earlier:
        try:
            if os.path.exists(old):
                if os.path.exists(new):
                    print(f"store: opened {new}; {old} also exists and was not moved", file=sys.stderr)
                    continue
                os.replace(old, new)
            # Also finishes a move that stopped between the file and its log.
            if os.path.exists(old + ".wal") and not os.path.exists(new + ".wal"):
                os.replace(old + ".wal", new + ".wal")
        except OSError as e:
            if e.errno != errno.EXDEV:
                raise
            raise StoreNotMoved(f"cannot move the store {old} to {new}: they are on different disks. Move {old} "
                                f"(and its .wal file, if any) there by hand, or pass --db {old}") from e


def open_store(path=None):
    """Open (or create) the database for writing. Raises StoreBusy when another process holds it.

    With no path, opens DEFAULT_DB, first moving a store found at EARLIER_DBS there."""
    default = path is None
    path = DEFAULT_DB if default else path
    d = os.path.dirname(os.path.abspath(path))
    os.makedirs(d, mode=0o700, exist_ok=True)
    os.chmod(d, 0o700)
    if default:
        move_earlier_store(DEFAULT_DB, EARLIER_DBS)
    # Kept for the whole process: DuckDB creates the WAL and temp files later, and they hold transcript text too.
    os.umask(0o077)
    try:
        con = duckdb.connect(path)
    except duckdb.IOException as e:
        if "lock" in str(e).lower():
            raise StoreBusy(BUSY) from e
        raise
    os.chmod(path, 0o600)
    con.execute(RAW_SCHEMA)
    con.execute(DERIVED_SCHEMA)
    for table in ("files", "sessions"):  # stores from before sources hold only Claude Code's
        con.execute(f"ALTER TABLE {table} ADD COLUMN IF NOT EXISTS source VARCHAR DEFAULT 'claude'")
    con.execute("ALTER TABLE error_marks ADD COLUMN IF NOT EXISTS muted BOOLEAN DEFAULT false")  # stores from before muted types
    if not con.execute("SELECT 1 FROM information_schema.columns WHERE table_name = 'error_marks' AND column_name = 'fix_decided'").fetchone():
        # Stores from before fix_decided. The column and its backfill are one transaction, so a crash between them leaves no column
        # that later opens would skip. Backfilled once, as the column is added: a row with a fix day, or with no fix day and not muted
        # (an undo, or a mute then an unmute that ran before this column existed), is decided. A muted row with no fix day stays
        # undecided: keeping a marker beats losing one.
        con.execute("BEGIN")
        try:
            con.execute("ALTER TABLE error_marks ADD COLUMN fix_decided BOOLEAN DEFAULT false")
            con.execute("UPDATE error_marks SET fix_decided = true WHERE fixed_on IS NOT NULL OR NOT muted")
            con.execute("COMMIT")
        except BaseException:
            con.execute("ROLLBACK")
            raise
    con.execute("ALTER TABLE requests ADD COLUMN IF NOT EXISTS speed VARCHAR")  # stores from before fast-mode pricing; NULL until rebuild
    # The USD cost a source states for a request (Grok's); NULL for sources that state none, so no line is read again.
    con.execute("ALTER TABLE requests ADD COLUMN IF NOT EXISTS reported_cost DOUBLE")
    # The context size a source states for a request (Grok's, whose token columns are a share of its turn's); 0 for a
    # Grok request whose tokens are not one call's, which states no context; NULL for sources that state none, whose
    # context is the request's input and cache tokens (metrics.context_of).
    con.execute("ALTER TABLE requests ADD COLUMN IF NOT EXISTS context_tokens BIGINT")
    con.execute("ALTER TABLE tool_calls ADD COLUMN IF NOT EXISTS result_bytes BIGINT")  # stores from before the Context page; NULL until rebuild
    con.execute("ALTER TABLE sessions ADD COLUMN IF NOT EXISTS context_window BIGINT")
    con.execute("ALTER TABLE sessions ADD COLUMN IF NOT EXISTS first_compaction_ts TIMESTAMP")
    for table in ("requests", "tool_calls"):  # stores from before the Live tree; NULL until rebuild
        con.execute(f"ALTER TABLE {table} ADD COLUMN IF NOT EXISTS lane VARCHAR")
    for old, new in PROJECT_ALIASES.items():  # names stored before the alias existed
        for table in ("projects_by_cwd", "sessions"):
            con.execute(f"UPDATE {table} SET project = ? WHERE project = ?", [new, old])
    return con


def set_error_fix(cur, category, day):
    """Mark the error type fixed on day (a date), or take the marker off (day None). Either way the store has now decided about
    the type's marker (fix_decided), so a late import from another tab cannot bring back a marker that was undone. An undo keeps
    the row, with no fix day. Other state of the row stays."""
    cur.execute("INSERT INTO error_marks (category, fixed_on, fix_decided) VALUES (?, ?, true) "
                "ON CONFLICT (category) DO UPDATE SET fixed_on = excluded.fixed_on, fix_decided = true", [category, day])


def set_error_muted(cur, category, muted):
    """Mute the error type (the page counts it as noise) or unmute it. Only `muted` changes: a fix day on the row stays, the row
    stays after an unmute, and a mute decides nothing about the type's fix marker (fix_decided stays as it is)."""
    cur.execute("INSERT INTO error_marks (category, muted) VALUES (?, ?) ON CONFLICT (category) DO UPDATE SET muted = excluded.muted",
                [category, muted])


def import_error_fixes(cur, fixes):
    """Take the markers {category: date} for the error types whose marker the store has not decided: no row, or a row that is only
    a mute. A type it has marked, or marked and undone, keeps what it has. One statement, so one transaction: the app's cap on
    the markers of an import keeps it within one insert chunk."""
    insert(cur, "error_marks", ["category", "fixed_on", "fix_decided"], [(c, d, True) for c, d in fixes.items()],
           tail="ON CONFLICT (category) DO UPDATE SET fixed_on = excluded.fixed_on, fix_decided = true WHERE NOT error_marks.fix_decided")


def insert(cur, table, cols, rows, tail="ON CONFLICT DO NOTHING", returning=None):
    """Multi-row insert; executemany is too slow in DuckDB. Returns the RETURNING values, if asked."""
    out = []
    if not rows:
        return out
    ph = "(" + ",".join("?" * len(cols)) + ")"
    step = max(1, 2000 // len(cols))
    for i in range(0, len(rows), step):
        chunk = rows[i:i + step]
        sql = f"INSERT INTO {table} ({','.join(cols)}) VALUES {','.join([ph] * len(chunk))} {tail}"
        if returning:
            sql += f" RETURNING {returning}"
        cur.execute(sql, [v for r in chunk for v in r])
        if returning:
            out += [r[0] for r in cur.fetchall()]
    return out


def update_from(cur, table, key, cols, rows, where=""):
    """UPDATE table SET cols FROM (VALUES rows) matched on key; rows are (key, *cols)."""
    if not rows:
        return
    ph = "(" + ",".join("?" * (len(cols) + 1)) + ")"
    sets = ", ".join(f"{c} = v.{c}" for c in cols)
    step = max(1, 2000 // (len(cols) + 1))
    for i in range(0, len(rows), step):
        chunk = rows[i:i + step]
        cur.execute(f"UPDATE {table} SET {sets} FROM (VALUES {','.join([ph] * len(chunk))}) v(k, {','.join(cols)}) "
                    f"WHERE {table}.{key} = v.k {where}", [x for r in chunk for x in r])


# ---------- project identity ----------

TEMP_PREFIXES = ("/private/var/folders/", "/var/folders/", "/private/tmp/", "/tmp/")
# Repositories whose folder was renamed: sessions from the old folder belong to the new project.
PROJECT_ALIASES = {"claude-errors-dashboard": "ai-ledger"}
# Folders where an app makes one working folder per chat (~/Documents/Codex/<date>/<slug>): one project for all of them.
APP_WORKSPACES = {os.path.expanduser("~/Documents/Codex") + "/": "codex-desktop"}


def resolve_project(cwd):
    name = project_of(cwd)
    return PROJECT_ALIASES.get(name, name)


@lru_cache(maxsize=4096)
def git_common_dir(cwd):
    """Worktrees share this directory. Reuse the lookup across ingest and dashboard reads."""
    if os.path.isdir(cwd):
        try:
            r = subprocess.run(["git", "-C", cwd, "rev-parse", "--path-format=absolute", "--git-common-dir"],
                               capture_output=True, text=True, timeout=2)
            common = r.stdout.strip().rstrip("/")
            if r.returncode == 0 and common:
                return common
        except (OSError, subprocess.TimeoutExpired):
            pass
    return None


def project_of(cwd):
    if not cwd:
        return "(unknown)"
    if cwd.startswith(TEMP_PREFIXES) or cwd.rstrip("/") in ("/tmp", "/private/tmp"):
        return "(temp)"
    for prefix, name in APP_WORKSPACES.items():
        if cwd.startswith(prefix):
            return name
    common = git_common_dir(cwd)
    if common:
        name = os.path.basename(common)
        if name.endswith(".git") and name != ".git":
            return name[:-4]
        return os.path.basename(os.path.dirname(common))
    # Worktree layouts: <repo>/.claude/worktrees/<name>, <repo>/worktrees/<name>, and a tool's own
    # hidden dir such as ~/.t3/worktrees/<repo>/<name>.
    head, sep, tail = cwd.rstrip("/").partition("/worktrees/")
    if sep and head.endswith("/.claude"):
        head = head[:-len("/.claude")]
    elif sep and os.path.basename(head).startswith(".") and tail:
        return tail.split("/")[0]
    p = head if sep else cwd.rstrip("/")
    return os.path.basename(p) or p


class Projects:
    """Project per cwd, resolved once and cached in projects_by_cwd so it stays stable."""

    def __init__(self, cur):
        self.cache = dict(cur.execute("SELECT cwd, project FROM projects_by_cwd").fetchall())

    def get(self, cur, cwd):
        if cwd not in self.cache:
            self.cache[cwd] = resolve_project(cwd)
            insert(cur, "projects_by_cwd", ["cwd", "project"], [(cwd, self.cache[cwd])])
        return self.cache[cwd]


# ---------- raw ingest ----------

def line_key(d, path, offset):
    if isinstance(d, dict):
        t = d.get("type")
        if d.get("uuid"):
            return d["uuid"]
        if t == "api-request-blob" and d.get("hash"):
            return "blob:" + d["hash"]
        if t == "api-request-shape" and d.get("shapeHash"):
            return "shape:" + d["shapeHash"]
        if t == "api-request" and d.get("id"):
            return "req:" + d["id"]
    return f"{path}:{offset}"


def transcript_files(root):
    return sorted(glob.glob(os.path.join(root, "*", "*.jsonl"))
                  + glob.glob(os.path.join(root, "*", "*", "subagents", "*.jsonl")))


unreadable = {}  # path -> (size, mtime) of a file that failed to read, so a later ingest skips it until it changes


def ingest(con, roots, log=None, usage=True):
    """Read new bytes of every transcript file under roots ({source: dir}). One transaction per file.

    Skips a source whose root is missing or not given, and a name not in SOURCES. Then, unless usage is False, reads
    roots["insights"], the usage-data directory of Claude Code's /insights, after the transcripts so a session new in
    this ingest is known first. stats["sessions"] holds the ids of the sessions that gained lines."""
    t0 = time.time()
    cur = con.cursor()
    known = {r[0]: r[1:] for r in cur.execute("SELECT path, size, read_offset, lines, seq, mtime FROM files").fetchall()}
    projects = Projects(cur)
    stats = dict(files=0, lines=0, inserted=0, sessions=set())
    found = [(name, path) for name, src in SOURCES.items() if os.path.isdir(roots.get(name) or "")
             for path in src.files(roots[name])]
    for name, path in found:
        try:
            st = os.stat(path)
        except OSError:
            continue
        size, offset, lines, seq, mtime = known.get(path, (0, 0, 0, 0, 0))
        if path in known and st.st_size == offset and st.st_mtime == mtime:
            continue
        if st.st_size < offset:  # rewritten or truncated: read again from the start; dedup drops repeats
            offset, lines = 0, 0
        if unreadable.get(path) == (st.st_size, st.st_mtime):
            continue
        try:
            data, whole = SOURCES[name].read(path, offset, st.st_size)
        except Exception as e:  # a corrupt or half-written .zst: skip it until it changes, keep ingesting the others
            unreadable[path] = (st.st_size, st.st_mtime)
            print(f"ingest: cannot read {path}: {type(e).__name__}: {e}", file=sys.stderr, flush=True)
            continue
        if whole:  # a compressed file, decompressed from its start; dedup drops the lines already stored
            offset, lines = 0, 0
            data += b"" if data.endswith(b"\n") else b"\n"
        end = data.rfind(b"\n") + 1
        if not end:
            continue
        n, ins, sids = ingest_chunk(cur, projects, name, path, data[:end], offset, lines, seq, st, whole)
        stats["sessions"] |= sids
        stats["files"] += 1
        stats["lines"] += n
        stats["inserted"] += ins
        if log:
            log(f"{path}: {n} lines, {ins} new")
    try:
        if usage:
            stats.update(insights.ingest(cur, roots.get("insights"), projects, log))
    except Exception as e:  # never fails transcript ingest; the message could quote a file, so only its type
        print(f"ingest: usage data failed: {type(e).__name__}", file=sys.stderr, flush=True)
        stats.update(usage_files=0, usage_skipped=1)
    stats["seconds"] = round(time.time() - t0, 2)
    return stats


def ingest_chunk(cur, projects, name, path, data, offset, lines, seq, st, whole=False):
    """Store and derive the complete lines in data, which starts at offset. A whole file's read_offset is its size.
    Returns the lines read, the lines new to the store and the ids of the sessions those new lines belong to."""
    src = SOURCES[name]
    decoded = []
    for raw in data.split(b"\n")[:-1]:
        text = raw.decode("utf-8", errors="replace")
        try:
            d = json.loads(text)
            ok = isinstance(d, dict)
        except ValueError:
            d, ok = None, False
        decoded.append((raw, text, d, ok))
    session, sub = src.placement(cur, path, (d for _, _, d, ok in decoded if ok))
    rows, parsed, seen = [], {}, set()
    pos = offset
    for raw, text, d, ok in decoded:
        key = src.key(d, path, pos)
        if key not in seen:
            seen.add(key)
            dd = d if ok else {}
            sid, *rest = src.fields(dd, path)
            rows.append((key, path, lines, pos, src.type(dd), session or sid, *rest, sub, ok, text))
            if ok:
                parsed[key] = d
        lines += 1
        pos += len(raw) + 1
    cur.execute("BEGIN")
    try:
        new = set(insert(cur, "raw_lines", ["key", "file", "line_no", "byte_offset", "type", "session_id", "uuid",
                                            "ts", "subagent", "parsed", "json"], rows, returning="key"))
        der = src.deriver(cur, projects, name, path, sub, seq)
        for r in rows:
            if r[0] in new and r[0] in parsed:
                der.add(parsed[r[0]], r[0])
        der.flush()
        insert(cur, "files", ["path", "size", "read_offset", "lines", "seq", "mtime", "last_ingest", "source"],
               [(path, st.st_size, st.st_size if whole else pos, lines, der.seq, st.st_mtime, datetime.now(timezone.utc).replace(tzinfo=None), name)],
               tail="ON CONFLICT (path) DO UPDATE SET size = excluded.size, read_offset = excluded.read_offset, "
                    "lines = excluded.lines, seq = excluded.seq, mtime = excluded.mtime, last_ingest = excluded.last_ingest")
        cur.execute("COMMIT")
    except BaseException:
        cur.execute("ROLLBACK")
        raise
    return len(rows), len(new), {r[5] for r in rows if r[0] in new and r[5]}


# ---------- derived layer ----------

def ts_of(s):
    """Transcript ISO timestamp ('...Z') to a naive UTC value DuckDB casts to TIMESTAMP."""
    return s.replace("T", " ").rstrip("Z")[:26] if isinstance(s, str) and s else None


SNAPSHOT_COLS = ["provider", "limit_id", "scope", "window_minutes", "resets_at", "observed_at", "used_percent", "plan", "reached"]


def snapshot(provider, limit_id, scope, window_minutes, resets_at, observed_at, used_percent, plan=None, reached=False):
    """One limit_snapshots row. resets_at is a UTC datetime, rounded to the minute: providers jitter it between reports."""
    reset = (resets_at.astimezone(timezone.utc).replace(tzinfo=None) + timedelta(seconds=30)).replace(second=0, microsecond=0)
    return (provider, limit_id, scope or "", window_minutes, reset, observed_at, float(used_percent), plan, bool(reached))


def write_snapshots(cur, rows):
    insert(cur, "limit_snapshots", SNAPSHOT_COLS, rows)


INTERRUPT = "[Request interrupted by user"
CONTEXT_COMMAND = "<command-name>/context</command-name>"  # a /context run's user line: it calls no model, so it is no prompt
TITLE_LINES = {"custom-title": ("customTitle", "custom"), "ai-title": ("aiTitle", "agent")}  # type -> (field, kind)


class Deriver:
    """Turns new Claude Code lines of one file into derived rows, then writes them in bulk.

    Another source's deriver subclasses it and overrides add: it fills the same dicts, and flush writes them."""

    def __init__(self, cur, projects, source, path, sub, seq):
        self.cur, self.projects, self.source, self.path, self.sub, self.seq = cur, projects, source, path, sub, seq
        self.sessions, self.requests, self.uses, self.results = {}, {}, {}, {}
        self.prompts, self.interrupted, self.hooks, self.followups = {}, set(), [], {}
        self.limits = []  # limit_snapshots rows; only sources whose transcripts report plan limits fill it
        self.titles = {}  # session_id -> {"custom" | "agent": newest title of that kind}; no sessions row of its own
        self.contexts = []  # (context_snapshots row, its context_parts rows); only Claude Code's /context lines fill it
        self.runs = {}  # (session_id, start_ms) -> its figures in RUN_FIGURES order; only cost-state lines fill it
        self.spawns = {}  # call id -> its spawns columns, from a spawn or delegation call
        self.named = {}  # call id -> (the columns a later line states of the call, whether they need the call stored)
        # Errors from earlier ingests of this file still waiting for Claude's next words.
        self.pending = dict(cur.execute(
            "SELECT tool_use_id, result_seq FROM tool_calls WHERE result_file = ? AND is_error AND followup IS NULL "
            "AND result_seq >= ?", [path, seq - 5]).fetchall())

    @property
    def lane(self):
        """The subagent thread this file's lines are (Source.lane), or None for the main thread. A property: Codex learns
        whether its file is a subagent's from the file's session_meta."""
        return SOURCES[self.source].lane(self.path) if self.sub else None

    def spawn(self, call_id, sid, kind, tool, description, ts, target=None):
        """A call that starts a subagent (kind subagent) or delegates a task (kind delegation, with its input's target)."""
        target = target if isinstance(target, dict) else {}
        if call_id and call_id not in self.spawns:
            self.spawns[call_id] = dict(session_id=sid, kind=kind, lane=self.lane, tool=tool, description=spawn_text(description),
                                        start_ts=ts, provider=text_or_none(target.get("providerInstanceId")),
                                        model=text_or_none(target.get("model")))

    def spawn_result(self, call_id, sid, need_call=True, **cols):
        """What a later line states of call call_id: the subagent it started (agent), or a delegation's provider, model and
        status. need_call: the line can follow any call (Claude Code's result lines), so it counts only for a call recorded
        in spawns, in this pass or stored."""
        cols = {k: v for k, v in cols.items() if isinstance(v, str) and v}
        if call_id and cols:
            old, need = self.named.get(call_id, ({}, need_call))
            self.named[call_id] = (old | cols | dict(session_id=sid), need and need_call)

    def session(self, d):
        sid = d.get("sessionId")
        if not sid:
            return None
        s = self.sessions.get(sid)
        if s is None:
            s = self.sessions[sid] = dict(cwd=None, git_branch=None, first=None, last=None, entrypoint=None,
                                          version=None, compactions=0, peak=0, peak_model=None,
                                          first_compaction=None, window=None)
        ts = ts_of(d.get("timestamp"))
        if ts:
            s["first"] = min(s["first"] or ts, ts)
            s["last"] = max(s["last"] or ts, ts)
        for k, src in (("cwd", "cwd"), ("git_branch", "gitBranch"), ("entrypoint", "entrypoint"), ("version", "version")):
            if not s[k] and d.get(src):
                s[k] = d[src]
        return s

    def add(self, d, key=None):
        """Derive line d. key is its raw_lines key, for a source whose rows name the line they came from (Grok's)."""
        t = d.get("type")
        if t in TITLE_LINES:  # written by /rename and by Claude Code itself; a subagent's title is not its session's
            title = d.get(TITLE_LINES[t][0])
            if not self.sub and d.get("sessionId") and isinstance(title, str) and title.strip():
                self.title(d["sessionId"], TITLE_LINES[t][1], title)
            return
        if t == "cost-state":  # no timestamp, cwd or version: it makes no sessions row, only its run's
            self.cost_state(d)
            return
        s = self.session(d)
        sid, ts = d.get("sessionId"), ts_of(d.get("timestamp"))
        msg = d.get("message") if isinstance(d.get("message"), dict) else {}
        content = msg.get("content")
        if t == "assistant":
            self.seq += 1
            self.assistant(d, s, sid, ts, msg, content)
        elif t == "user":
            if isinstance(content, list) and any(isinstance(x, dict) and x.get("type") == "tool_result" for x in content):
                self.seq += 1
            self.user(d, sid, ts, content)
        elif t == "system" and d.get("subtype") == "compact_boundary" and s and not (self.sub or d.get("isSidechain")):
            s["compactions"] += 1
            if ts:
                s["first_compaction"] = min(s["first_compaction"] or ts, ts)
        elif t == "system" and d.get("subtype") == "local_command":
            self.context_usage(d, sid, ts)
        elif t == "system" and d.get("subtype") == "stop_hook_summary":
            errs = bool(d.get("hookErrors"))
            for h in d.get("hookInfos") or []:
                # Claude Code does not say which hook produced an error; one without a duration did not finish.
                self.hooks.append((sid, ts, "stop_summary", "Stop", h.get("command"), h.get("durationMs"),
                                   errs and h.get("durationMs") is None))
        elif t == "attachment" and isinstance(d.get("attachment"), dict):
            a = d["attachment"]
            at = a.get("type") or ""
            if at in ("hook_success", "hook_non_blocking_error", "hook_blocking_error", "hook_cancelled"):
                self.hooks.append((sid, ts, "attachment", a.get("hookName"), a.get("command"), a.get("durationMs"),
                                   at != "hook_success"))

    def title(self, sid, kind, title):
        self.titles.setdefault(sid, {})[kind] = title

    def cost_state(self, d):
        """A run's running totals, which Claude Code writes as it exits, subagent work included. Only a main file holds them.
        The format is undocumented: a line without its session, its run or an integer figure is skipped."""
        sid, start, figures = d.get("sessionId"), d.get("startTime"), [d.get(k) for k in RUN_FIGURES.values()]
        if self.sub or not isinstance(sid, str) or not sid or not all(is_int(v) for v in (start, *figures)):
            return
        # Merged here as well as by flush's greatest(): one INSERT ... ON CONFLICT cannot update the same row twice in DuckDB,
        # so a run with two lines in this pass must reach it as one row.
        old = self.runs.get((sid, start))
        self.runs[(sid, start)] = figures if old is None else [max(a, b) for a, b in zip(old, figures)]

    def context_usage(self, d, sid, ts):
        """A /context result: the structured contextUsage object, never the Markdown in content. Skipped without its categories."""
        cu = d.get("contextUsage")
        if not d.get("uuid") or not isinstance(cu, dict) or not isinstance(cu.get("categories"), list):
            return
        parts = []
        for kind, field, name, detail in CONTEXT_PARTS:
            items = cu.get(field)
            for x in items if isinstance(items, list) else []:
                if isinstance(x, dict):
                    parts.append((kind, text_or_none(x.get(name)), text_or_none(x.get(detail)) if detail else None,
                                  text_or_none(x.get("kind")) if kind == "category" else None, int_or_none(x.get("tokens"))))
        self.contexts.append(((d["uuid"], sid, ts, d.get("cwd"), text_or_none(d.get("version")), text_or_none(cu.get("model")),
                               int_or_none(cu.get("raw_max_tokens")), int_or_none(cu.get("total_tokens"))), parts))

    def assistant(self, d, s, sid, ts, msg, content):
        mid = msg.get("id")
        model = msg.get("model")
        if mid and mid not in self.requests and model and model != "<synthetic>":
            u = msg.get("usage") or {}
            cw = u.get("cache_creation_input_tokens") or 0
            cc = u.get("cache_creation") or {}
            c1h = cc.get("ephemeral_1h_input_tokens") or 0
            c5m = cc.get("ephemeral_5m_input_tokens") if "ephemeral_5m_input_tokens" in cc else cw - c1h
            inp, cr = u.get("input_tokens") or 0, u.get("cache_read_input_tokens") or 0
            sub = self.sub or bool(d.get("isSidechain"))
            self.requests[mid] = (mid, sid, ts, model, d.get("effort"), sub, inp, u.get("output_tokens") or 0,
                                  (u.get("output_tokens_details") or {}).get("thinking_tokens") or 0, cr, c5m or 0, c1h,
                                  d.get("thinkingDurationMs"), msg.get("stop_reason"), u.get("speed"), None, None, self.lane)
            if s and not sub and inp + cr + cw > s["peak"]:
                s["peak"], s["peak_model"] = inp + cr + cw, model
        if not isinstance(content, list):
            return
        for x in content:
            if not isinstance(x, dict):
                continue
            if x.get("type") == "tool_use" and x.get("id") and x["id"] not in self.uses:
                name, inp = x.get("name") or "?", x.get("input")
                summary = summarize_input(name, inp)
                shell = name in SHELL_TOOLS
                self.uses[x["id"]] = dict(
                    session_id=sid, tool=name, mcp_server=mcp_server_of(name),
                    skill=inp.get("skill") if name == "Skill" and isinstance(inp, dict) else None,
                    input_summary=summary, start_ts=ts, subagent=self.sub or bool(d.get("isSidechain")),
                    is_commit=shell and GIT_COMMIT.search(summary) is not None,
                    is_test=shell and runs_tests(summary))
                inp = inp if isinstance(inp, dict) else {}
                if name in SPAWN_TOOLS:
                    self.spawn(x["id"], sid, "subagent", name, inp.get("description"), ts)
                elif name == DELEGATE:
                    self.spawn(x["id"], sid, "delegation", name, inp.get("title"), ts, inp.get("target"))
            elif x.get("type") in ("text", "thinking"):
                said = ((x.get("text") if x.get("type") == "text" else x.get("thinking")) or "").strip()
                if said:
                    self.followup(said[:500])

    def followup(self, said):
        """Claude's first words after an error, within the next five tool rows: usually its diagnosis."""
        for tid, rseq in list(self.pending.items()):
            if self.seq - rseq <= 5:
                self.followups[tid] = said
            del self.pending[tid]

    def user(self, d, sid, ts, content):
        pid = d.get("promptId")
        text = content if isinstance(content, str) else "\n".join(
            x.get("text") or "" for x in content if isinstance(x, dict) and x.get("type") == "text") if isinstance(content, list) else ""
        if INTERRUPT in text and pid:
            self.interrupted.add(pid)
        if isinstance(content, list):
            for x in content:
                if isinstance(x, dict) and x.get("type") == "tool_result" and x.get("tool_use_id") and x["tool_use_id"] not in self.results:
                    err = bool(x.get("is_error"))
                    self.results[x["tool_use_id"]] = dict(end_ts=ts, is_error=err,
                                                         error=error_text(x.get("content")) if err else None,
                                                         prompt_id=pid, session_id=sid, seq=self.seq,
                                                         bytes=text_bytes(x.get("content")),
                                                         sub=self.sub or bool(d.get("isSidechain")))
                    if err:
                        self.pending[x["tool_use_id"]] = self.seq
                    # An Agent or Task result names the subagent; a delegation's result states its task's status and target.
                    done = d.get("toolUseResult") if isinstance(d.get("toolUseResult"), dict) else {}
                    meta = d.get("mcpMeta") if isinstance(d.get("mcpMeta"), dict) else {}
                    task = meta.get("structuredContent") if isinstance(meta.get("structuredContent"), dict) else {}
                    self.spawn_result(x["tool_use_id"], sid, agent=done.get("agentId"), status=task.get("status"),
                                      model=task.get("model"), provider=task.get("providerInstanceId"))
        origin = (d.get("origin") or {}).get("kind") if isinstance(d.get("origin"), dict) else None
        human = (pid and not d.get("isMeta") and not d.get("isSidechain") and origin in (None, "human")
                 and text.strip() and not text.lstrip().startswith((INTERRUPT, CONTEXT_COMMAND))
                 and not any(isinstance(x, dict) and x.get("type") == "tool_result" for x in (content if isinstance(content, list) else [])))
        if human and pid not in self.prompts:
            self.prompts[pid] = (pid, sid, ts, False)

    def flush(self):
        cur = self.cur
        srows = []
        for sid, s in self.sessions.items():
            proj = self.projects.get(cur, s["cwd"]) if s["cwd"] else None
            srows.append((sid, proj, s["cwd"], s["git_branch"], s["first"], s["last"], s["entrypoint"], s["version"],
                          s["compactions"], s["peak"], s["peak_model"], self.source, s["window"], s["first_compaction"]))
        insert(cur, "sessions", ["session_id", "project", "cwd", "git_branch", "first_ts", "last_ts", "entrypoint",
                                 "version", "compactions", "peak_context", "peak_model", "source", "context_window",
                                 "first_compaction_ts"], srows,
               tail="ON CONFLICT (session_id) DO UPDATE SET project = coalesce(sessions.project, excluded.project), "
                    "cwd = coalesce(sessions.cwd, excluded.cwd), git_branch = coalesce(sessions.git_branch, excluded.git_branch), "
                    "first_ts = least(sessions.first_ts, excluded.first_ts), last_ts = greatest(sessions.last_ts, excluded.last_ts), "
                    "entrypoint = coalesce(sessions.entrypoint, excluded.entrypoint), version = coalesce(sessions.version, excluded.version), "
                    "compactions = sessions.compactions + excluded.compactions, "
                    "peak_model = CASE WHEN excluded.peak_context > sessions.peak_context THEN excluded.peak_model ELSE sessions.peak_model END, "
                    "peak_context = greatest(sessions.peak_context, excluded.peak_context), "
                    "context_window = coalesce(excluded.context_window, sessions.context_window), "
                    "first_compaction_ts = CASE WHEN sessions.compactions > 0 AND sessions.first_compaction_ts IS NULL THEN NULL "  # an un-rebuilt store: the first is unknown
                    "ELSE least(sessions.first_compaction_ts, excluded.first_compaction_ts) END")
        insert(cur, "requests", ["message_id", "session_id", "ts", "model", "effort", "subagent", "input", "output",
                                 "thinking", "cache_read", "cache_5m", "cache_1h", "thinking_ms", "stop_reason", "speed",
                                 "reported_cost", "context_tokens", "lane"],
               list(self.requests.values()))
        self.flush_tools()
        self.flush_spawns()
        insert(cur, "prompts", ["prompt_id", "session_id", "ts", "interrupted"], list(self.prompts.values()))
        if self.interrupted:
            update_from(cur, "prompts", "prompt_id", ["interrupted"], [(p, True) for p in self.interrupted])
        insert(cur, "hooks", ["session_id", "ts", "source", "hook", "command", "duration_ms", "is_error"], self.hooks, tail="")
        write_snapshots(cur, self.limits)
        insert(cur, "session_titles", ["session_id", "custom", "agent"],
               [(sid, t.get("custom"), t.get("agent")) for sid, t in self.titles.items()],
               tail="ON CONFLICT (session_id) DO UPDATE SET custom = coalesce(excluded.custom, session_titles.custom), "
                    "agent = coalesce(excluded.agent, session_titles.agent)")
        self.flush_contexts()
        # A line read again, or copied into another file, states figures the run already has: greatest() keeps them as they are.
        insert(cur, "session_runs", ["session_id", "start_ms", *RUN_FIGURES],
               [(sid, start, *f) for (sid, start), f in self.runs.items()],
               tail="ON CONFLICT (session_id, start_ms) DO UPDATE SET " + ", ".join(
                   f"{c} = greatest(session_runs.{c}, excluded.{c})" for c in RUN_FIGURES))
        # Errors still open stay in self.pending; the next ingest reloads them from tool_calls.
        update_from(cur, "tool_calls", "tool_use_id", ["followup"], list(self.followups.items()), where="AND tool_calls.followup IS NULL")

    def flush_contexts(self):
        """Snapshots new to the store, and the parts of those only, so a line read twice adds no part twice."""
        if not self.contexts:
            return
        cur = self.cur
        snaps = [(uuid, sid, ts, self.projects.get(cur, cwd) if cwd else None, cwd, *rest)
                 for (uuid, sid, ts, cwd, *rest), _ in self.contexts]
        new = set(insert(cur, "context_snapshots", ["uuid", "session_id", "ts", "project", "cwd", "version", "model", "context_window",
                                                    "total"], snaps, returning="uuid"))
        insert(cur, "context_parts", ["uuid", "seq", "kind", "name", "detail", "state", "tokens"],
               [(snap[0], i, *part) for snap, parts in self.contexts if snap[0] in new for i, part in enumerate(parts)])

    def flush_tools(self):
        cur = self.cur
        orphans = [tid for tid in self.results if tid not in self.uses]
        earlier = {}
        for i in range(0, len(orphans), 1000):
            ids = orphans[i:i + 1000]
            earlier.update({r[0]: r[1:] for r in cur.execute(
                f"SELECT tool_use_id, tool, input_summary, end_ts IS NOT NULL FROM tool_calls WHERE tool_use_id IN ({','.join('?' * len(ids))})", ids).fetchall()})
        cols = ["tool_use_id", "session_id", "tool", "mcp_server", "skill", "input_summary", "start_ts", "end_ts", "is_error",
                "error", "category", "followup", "subagent", "is_commit", "is_test", "test_passed", "result_file", "result_seq",
                "result_bytes", "lane"]
        new, done = [], []
        denied = set()
        for tid, u in self.uses.items():
            r = self.results.get(tid)
            new.append(self.tool_row(tid, u, r, u["tool"], u["input_summary"], denied))
        for tid in orphans:
            r = self.results[tid]
            if tid in earlier:
                tool, summary, has_result = earlier[tid]
                if not has_result:
                    row = self.tool_row(tid, None, r, tool, summary, denied)
                    done.append((tid,) + row[7:12] + row[15:19])  # the result's columns: the call keeps its lane
            else:
                new.append(self.tool_row(tid, dict(session_id=r["session_id"], tool="?", mcp_server=None, skill=None,
                                                   input_summary="", start_ts=None, subagent=r["sub"], is_commit=False,
                                                   is_test=False), r, "?", "", denied))
        insert(cur, "tool_calls", cols, new)
        update_from(cur, "tool_calls", "tool_use_id", cols[7:12] + cols[15:19], done, where="AND tool_calls.end_ts IS NULL")
        self.interrupted |= denied

    def flush_spawns(self):
        """One upsert of the spawn calls and of what later lines state of them, so the call and such a line can come in either
        order and in different ingests. A value a line states replaces none; a delegation's provider and model from its
        input (a call's row, kind set) stand over those its result states."""
        waiting = [c for c, (_, need) in self.named.items() if need and c not in self.spawns]
        stored = {r[0] for r in self.cur.execute("SELECT call_id FROM spawns WHERE list_contains(?, call_id)",
                                                 [waiting]).fetchall()} if waiting else set()
        rows = {c: cols for c, (cols, need) in self.named.items() if not need or c in self.spawns or c in stored}
        for c, cols in self.spawns.items():
            rows[c] = rows.get(c, {}) | {k: v for k, v in cols.items() if v is not None}
        names = ["session_id", "kind", "lane", "tool", "description", "start_ts", "agent", "provider", "model", "status"]
        first = ("provider", "model")
        sets = [f"{k} = coalesce(excluded.{k}, spawns.{k})" for k in names if k not in first] + [
            f"{k} = CASE WHEN excluded.kind IS NULL THEN coalesce(spawns.{k}, excluded.{k}) ELSE coalesce(excluded.{k}, spawns.{k}) END"
            for k in first]
        insert(self.cur, "spawns", ["call_id", *names], [(c, *(cols.get(k) for k in names)) for c, cols in rows.items()],
               tail="ON CONFLICT (call_id) DO UPDATE SET " + ", ".join(sets))

    def tool_row(self, tid, u, r, tool, summary, denied):
        u = u or {}
        cat = categorize(r["error"], tool, summary) if r and r["is_error"] else None
        if cat == "user_denied" and r["prompt_id"]:
            denied.add(r["prompt_id"])
        return (tid, u.get("session_id"), u.get("tool"), u.get("mcp_server"), u.get("skill"), u.get("input_summary"),
                u.get("start_ts"), r and r["end_ts"], r and r["is_error"], r and r["error"] and r["error"][:700], cat,
                None, u.get("subagent"), u.get("is_commit"), u.get("is_test"),
                None if not r else not r["is_error"], self.path if r else None,
                r and r["seq"], r and r["bytes"], self.lane)


# The lists of a contextUsage object that become context_parts: (kind, list, the field of its name, the field of its detail).
CONTEXT_PARTS = (("category", "categories", "name", None), ("mcp_tool", "mcp_tools", "name", "server_name"),
                 ("memory_file", "memory_files", "path", "type"), ("agent", "agents", "agent_type", "source"),
                 ("skill", "skills", "name", "source"))


# The session_runs figure columns, each with the cost-state line's key it comes from.
RUN_FIGURES = {"api_ms": "totalAPIDuration", "tool_ms": "totalToolDuration", "lines_added": "totalLinesAdded",
               "lines_removed": "totalLinesRemoved"}


def text_or_none(v):
    return v if isinstance(v, str) else None


SPAWN_TOOLS = ("Agent", "Task")  # Claude Code's tools that start a subagent
DELEGATE = "mcp__t3-code__delegate_task"  # the tool that delegates a task to another agent, in any source
SPAWN_TEXT = 300  # the longest description spawns keeps: the Live tree never shows more


def spawn_text(v):
    """A spawn call's description as spawns keeps it: its first SPAWN_TEXT characters, or None for no text."""
    return v[:SPAWN_TEXT] if isinstance(v, str) and v else None


def mcp_server_of(tool):
    """The MCP server a Claude Code tool name mcp__<server>__<tool> belongs to (everything before its last "__"), the key
    tool_calls.mcp_server stores; None for another name or a non-string. The Context payload keys a /context snapshot's
    MCP tools by the same rule, so a snapshot's server and its calls cannot drift apart."""
    return tool[5:].rsplit("__", 1)[0] if isinstance(tool, str) and tool.startswith("mcp__") else None


def is_int(v):
    return isinstance(v, int) and not isinstance(v, bool)


def int_or_none(v):
    return int(v) if isinstance(v, (int, float)) and not isinstance(v, bool) else None


def text_bytes(content):
    """The UTF-8 length of the text of a tool result's content: a string, or the text blocks of a list (an image counts nothing)."""
    if isinstance(content, str):
        return len(content.encode("utf-8"))
    if isinstance(content, list):
        return len("\n".join(x["text"] for x in content if isinstance(x, dict) and isinstance(x.get("text"), str)).encode("utf-8"))
    return 0


def line_fields(d, path):
    """The raw_lines columns session_id, uuid and ts of a Claude Code line."""
    return d.get("sessionId"), d.get("uuid"), d.get("timestamp")


def line_type(d):
    """The raw_lines type of a Claude Code or Codex line."""
    return d.get("type")


def prompt_text(d, pid):
    """The text of human prompt pid if Claude Code line d holds it, else None."""
    if d.get("promptId") != pid or d.get("isMeta"):
        return None
    content = (d.get("message") or {}).get("content")
    text = content if isinstance(content, str) else "\n".join(
        x.get("text") or "" for x in content if isinstance(x, dict) and x.get("type") == "text") if isinstance(content, list) else ""
    return text.strip() or None


def live_items(d):
    """What the Live page shows of Claude Code line d, as dicts keyed by k: prompt, reply, interrupt, request, tool_use,
    tool_result and compaction. Text stays in the items; live.py drops it unless the page asks for it. A tool_use
    carries its input's timeout in milliseconds, when it has one."""
    t = d.get("type")
    msg = d.get("message") if isinstance(d.get("message"), dict) else {}
    content = msg.get("content")
    blocks = [x for x in content if isinstance(x, dict)] if isinstance(content, list) else []
    if t == "system" and d.get("subtype") == "compact_boundary":
        return [dict(k="compaction", pre=(d.get("compactMetadata") or {}).get("preTokens"))]
    if t == "assistant":
        items = []
        model = msg.get("model")
        if msg.get("id") and model and model != "<synthetic>":
            u = msg.get("usage") or {}
            items.append(dict(k="request", id=msg["id"], model=model, output=u.get("output_tokens") or 0,
                              context=sum(u.get(f) or 0 for f in ("input_tokens", "cache_read_input_tokens", "cache_creation_input_tokens"))))
        said = "\n".join(x.get("text") or "" for x in blocks if x.get("type") == "text").strip()
        if said:
            items.append(dict(k="reply", text=said))
        for x in blocks:
            if x.get("type") == "tool_use" and x.get("id"):
                inp = x.get("input") if isinstance(x.get("input"), dict) else {}
                items.append(dict(k="tool_use", id=x["id"], tool=x.get("name") or "?", summary=summarize_input(x.get("name"), inp),
                                  description=inp.get("description") if isinstance(inp.get("description"), str) else None,
                                  timeout=inp.get("timeout") if isinstance(inp.get("timeout"), (int, float)) else None))
        return items
    if t != "user":
        return []
    results = [x for x in blocks if x.get("type") == "tool_result" and x.get("tool_use_id")]
    if results:
        agent = (d.get("toolUseResult") or {}).get("agentId") if isinstance(d.get("toolUseResult"), dict) else None
        return [dict(k="tool_result", id=x["tool_use_id"], error=error_text(x.get("content")) if x.get("is_error") else None,
                     output=text_of(x.get("content")), agent=agent) for x in results]
    text = (content if isinstance(content, str) else "\n".join(x.get("text") or "" for x in blocks if x.get("type") == "text")).strip()
    if INTERRUPT in text:
        return [dict(k="interrupt")]
    origin = (d.get("origin") or {}).get("kind") if isinstance(d.get("origin"), dict) else None
    if text and d.get("promptId") and not d.get("isMeta") and not d.get("isSidechain") and origin in (None, "human"):
        return [dict(k="prompt", text=text)]
    return []


def read_from(path, offset, size):
    """The bytes of a plain file from offset to size, and False: the file is read incrementally."""
    with open(path, "rb") as fh:
        fh.seek(offset)
        return fh.read(size - offset), False


def agent_lane(path):
    """The id of the Claude Code subagent whose lines file path holds: the <id> of agent-<id>.jsonl."""
    name = path.rsplit("/", 1)[-1]
    return name[len("agent-"):-len(".jsonl")] if name.startswith("agent-") and name.endswith(".jsonl") else name


class Turns(NamedTuple):
    """The lines a source writes at a turn's start and end, as Source.turns. Each line is told by a value: its
    raw_lines.type or, for a source whose marks share one type, the string at a JSON path of the line."""
    start: tuple  # the values of a turn start
    end: tuple  # the values of a turn end
    type: str | None = None  # with path: the raw_lines.type the mark lines share
    path: str | None = None  # the JSON path of a line's value; None when the value is the line's raw_lines.type


class Source(NamedTuple):
    files: Callable  # root -> transcript paths
    key: Callable  # (line, path, offset) -> dedup key
    deriver: type  # Deriver or a subclass
    # (cur, path, lines) -> (the session of the file's raw lines, or None for what fields gives, whether the file holds subagent
    # work). lines are the parsed lines of the chunk being stored, none when the file is stored already.
    placement: Callable
    fields: Callable = line_fields  # (line, path) -> raw_lines session_id, uuid, ts
    read: Callable = read_from  # (path, offset, size) -> (bytes, whole); whole: the file decompressed from its start
    prompt_text: Callable = prompt_text  # (line, prompt_id) -> the prompt's text if the line holds it, else None
    prompt_type: str = "user"  # raw_lines.type of the lines that hold prompt text
    live_items: Callable = live_items  # line -> what the Live page shows of it
    # raw_lines.type of the line written as a session closes, or None for a source that writes none. Claude Code writes
    # cost-state (no timestamp) when it exits, Grok a session_end hook line (timed); a resumed session writes on after it.
    close_type: str | None = "cost-state"
    type: Callable = line_type  # line ({} when it is not a JSON object) -> its raw_lines type
    # The lines that start and end a turn, or None for a source that writes none (Claude Code): the Live page then
    # reads a thread's state from its prompts, replies and tool results. live_items gives turn_start and turn_end for them.
    turns: Turns | None = None
    lane: Callable = agent_lane  # path of a file of subagent lines -> the subagent's id, the lane of its Live events
    # (raw_lines.type, text in the line) of the lines whose live_items give an agent item: the id of a spawn call and
    # the subagent it started. None for a source that writes none: Claude Code names the call in agent-<id>.meta.json
    # beside the subagent's lines, Grok only in the call's result.
    spawn: tuple | None = None
    compaction: tuple = ("system", '"compact_boundary"')  # (raw_lines.type, text in the line, '' for any) of a compaction line
    # (cur, {session: prompt id}) -> {session: the prompt's text}, for a source whose prompt lines do not name their prompt;
    # None: titles finds the lines by the prompt id and reads them with prompt_text.
    prompt_texts: Callable | None = None


def compaction_filter(alias=""):
    """(SQL condition, params) that holds for a raw_lines row that marks a compaction, in any source. alias is the
    table's alias with its dot, when the query gives it one."""
    marks = sorted({src.compaction for src in SOURCES.values()})
    return ("(" + " OR ".join(f"{alias}type = ? AND contains({alias}json, ?)" for _ in marks) + ")", [x for mark in marks for x in mark])


from . import codex  # noqa: E402  (it subclasses Deriver)
from . import grok  # noqa: E402  (it subclasses Deriver)
from . import limits  # noqa: E402  (it writes snapshots through this module)
from . import insights  # noqa: E402  (it reads usage data through this module)

SOURCES = {"claude": Source(transcript_files, line_key, Deriver, lambda cur, path, lines: (None, "/subagents/" in path)),
           "codex": Source(codex.files, codex.key, codex.CodexDeriver, codex.placement, codex.fields, codex.read,
                            codex.prompt_text, "event_msg", codex.live_items, None,
                            turns=Turns(("task_started",), ("task_complete", "turn_aborted"), "event_msg", "$.payload.type"),
                            lane=lambda path: codex.ids(path)[1], spawn=("event_msg", '"SubAgentActivity"'),
                            compaction=("compacted", "")),
           "grok": Source(grok.files, grok.key, grok.GrokDeriver, grok.placement, grok.fields,
                          prompt_text=grok.prompt_text, prompt_type="user_message_chunk", prompt_texts=grok.prompt_texts,
                          live_items=grok.live_items, close_type="session_end", type=grok.line_type,
                          turns=Turns(("user_message_chunk",), ("turn_completed",)), lane=lambda path: grok.ids(path)[0],
                          compaction=("auto_compact_completed", ""))}


def rebuild(con, log=None):
    """Drop the derived tables and replay them from raw_lines, file by file in byte order."""
    t0 = time.time()
    cur = con.cursor()
    for t in DERIVED:
        cur.execute(f"DROP TABLE IF EXISTS {t}")
    cur.execute(DERIVED_SCHEMA)
    projects = Projects(cur)
    files = cur.execute("SELECT DISTINCT r.file, coalesce(f.source, 'claude') FROM raw_lines r "
                        "LEFT JOIN files f ON f.path = r.file ORDER BY 1").fetchall()
    for path, name in files:
        src = SOURCES[name]
        cur.execute("BEGIN")
        try:
            session, sub = src.placement(cur, path, ())
            if session is not None:  # lines stored before a source placed its files by their own records
                cur.execute("UPDATE raw_lines SET session_id = ?, subagent = ? WHERE file = ?", [session, sub, path])
            der = src.deriver(cur, projects, name, path, sub, 0)
            for key, text in cur.execute("SELECT key, json FROM raw_lines WHERE file = ? AND parsed ORDER BY byte_offset", [path]).fetchall():
                der.add(json.loads(text), key)
            der.flush()
            cur.execute("UPDATE files SET seq = ? WHERE path = ?", [der.seq, path])
            cur.execute("COMMIT")
        except BaseException:
            cur.execute("ROLLBACK")
            raise
        if log:
            log(path)
    limits.rederive_polls(cur)  # snapshots of polled limits come from limit_polls, not from transcript lines
    insights.rederive(cur)  # facets and session meta come from usage_files
    return dict(files=len(files), seconds=round(time.time() - t0, 2))
