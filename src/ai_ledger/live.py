"""The Live page's payloads: the active sessions with their state, and one session's events and figures.

Events come from the stored transcript lines through each source's live_items, so a running tool shows before the
derived tool_calls know of it. Totals (cost, requests, tool calls, errors) come from the derived tables, as on the other
pages. Prompt, reply and tool-output text leave this module only when the caller asks for it, and so do a session title
made from the first prompt, a subagent's prompt and tool inputs and descriptions longer than INPUT_CAP."""
import json
import re
import shlex
import threading
from collections import OrderedDict
from datetime import datetime, timedelta, timezone

import duckdb

from . import metrics, store, titles
from .categorize import SHELL_TOOLS

ACTIVE = timedelta(minutes=10)  # a session with a line this recent is listed
IDLE = timedelta(minutes=5)  # no line for this long: idle, whatever else the lines say
APPROVAL = timedelta(seconds=30)  # a shell call pending this long is likely waiting for approval
APPROVAL_TOOLS = SHELL_TOOLS | {"exec"}  # Codex's exec runs a script that calls the shell
LONG = timedelta(seconds=120)  # a call with a timeout above this runs long: pending past APPROVAL, it is no approval wait
FIRST_LOAD = 500  # events on a first load
FIRST_LINES = FIRST_LOAD * 6  # lines read for a first load: most lines show no event
OVERLAP = timedelta(seconds=60)  # a catch-up reads again this far before its cursor: some lines are written late
STATE_LINES = 200  # newest lines read per session for the active list
FETCH_KEYS = 500  # the stored lines one query reads by key, at most
KEPT_BYTES = 64 * 1024 * 1024  # the stored text of the lines Lines keeps, at most
KEPT_LINES = 200_000  # the lines Lines keeps, at most: an entry that holds only values weighs nothing
TEXT_CAP = 4096  # characters of one tool result sent with text
INPUT_CAP = 300  # characters of a tool input or description sent without text, as Codex's live summaries
PROMPT_TOOLS = {"Agent", "Task", "spawn_agent", "spawn_subagent"}  # their input is a prompt: without text, their description stands in
ERROR_CAP = 700  # as tool_calls.error
PULSE = timedelta(minutes=10)  # the span of a session's pulse: context growth and tool calls
QUIET_TOOLS = {"Read", "Grep", "Glob", "read_file", "grep", "list_dir"}  # tools that only read (Grok's last three): the page can hide their calls
# Shell commands that only read, search or print. Codex names no Read or Grep tool: its exec_command reads and searches
# through these. A command with no flag that writes or runs a program reads whatever its words. One with such a flag
# (sed -i, sort -o, find -delete, rg --pre) reads only when each word that starts with - is in full a flag listed here,
# among those agents read with: a shortened or unknown flag is not. A short flag that takes a value ends its cluster.
QUIET_COMMANDS = dict.fromkeys(("grep", "cat", "ls", "head", "tail", "wc", "nl", "cd", "pwd", "echo")) | {
    "rg": re.compile(r"-[cFHiIlLnNosSuUvwx.]*(?:[ABCegmtT].*)?|--(?:hidden|files|no-ignore|ignore-case|smart-case|case-sensitive"
                     r"|fixed-strings|line-number|no-line-number|no-heading|with-filename|no-filename|files-with-matches"
                     r"|files-without-match|count|only-matching|word-regexp|invert-match|multiline|glob|iglob|type|type-not"
                     r"|max-count|max-depth|context|after-context|before-context|sort|color)(?:=.*)?"),
    "sort": re.compile(r"-[bfhnruV]*(?:[kt].*)?|--(?:reverse|unique|numeric-sort|human-numeric-sort|version-sort|ignore-case"
                       r"|key|field-separator)(?:=.*)?"),
    "find": re.compile(r"-(?:name|iname|path|type|maxdepth|mindepth|mtime|mmin|newer|size|empty|not|o|a|print|print0|prune|\d+\w?)"),
    "sed": re.compile(r"-n")}
SED_PRINT = re.compile(r"\d+(?:,\d+)?p(?:;\d+(?:,\d+)?p)*")  # the one sed script that is quiet, with -n: lines to print
# What quiet reads of a shell line: words, quotes, SEPARATORS and the redirections of NO_WRITE. A line with more is not
# quiet. UNREAD is what shlex reads otherwise than the shell does, or what changes the words after they are read: an
# escape, a substitution or an expansion, and a character of MASK. shlex drops the quotes, so the operators and the
# expansion characters inside them are masked first: the ones it then gives are the shell's own.
OPERATORS, EXPANSIONS = "();<>|&", "*?[{^#"  # ^ and # are zsh's, with EXTENDED_GLOB; # also starts a comment
MASK = str.maketrans(OPERATORS + EXPANSIONS, "".join(map(chr, range(0xE000, 0xE000 + len(OPERATORS + EXPANSIONS)))))
UNMASK = {masked: char for char, masked in MASK.items()}
QUOTED = re.compile(r"""'[^']*'|"[^"]*\"""")  # exact on a line with nothing of UNREAD
UNREAD = re.compile(r"[\\`$%s]" % "".join(map(chr, UNMASK)))
SEPARATORS = {";", "&&", "||", "|"}
NO_WRITE = {">": {"/dev/null"}, ">&": {"1", "2"}}  # a redirection that writes no file, by the word after it
SHELLS = {"bash", "sh", "zsh"}  # `bash -lc '…'` runs its last word as a line of its own, when the word is whole in quotes

def now_utc():
    return datetime.now(timezone.utc)


def parse_ts(s):
    """A transcript timestamp ('...Z') as an aware UTC datetime, or None."""
    if not isinstance(s, str) or not s:
        return None
    try:
        t = datetime.fromisoformat(s.replace("Z", "+00:00"))
    except ValueError:
        return None
    return t if t.tzinfo else t.replace(tzinfo=timezone.utc)


def iso(t):
    return t.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%f")[:23] + "Z" if t else None


def aware(t):
    """A stored time (UTC, no zone) as an aware one, or None."""
    return t.replace(tzinfo=timezone.utc) if t else None


def source_of(name):
    """The store.Source named name; Claude Code's for a name that is none."""
    return store.SOURCES.get(name) or store.SOURCES["claude"]


def lane_of(path, source):
    """The id of the subagent whose lines file path holds, as its source tells it (Source.lane): Claude Code's
    agent-<id>.jsonl, a Codex thread."""
    return source_of(source).lane(path)


def quiet(tool, summary):
    """Whether a tool call only reads: a tool of QUIET_TOOLS, or a shell call whose every simple command reads, as reads
    tells. A call that cannot be read for certain is not quiet: a line simple_commands refuses, Codex's exec, which runs
    a script, and a summary Codex cut short."""
    if tool in QUIET_TOOLS:
        return True
    if tool not in SHELL_TOOLS:
        return False
    cmd = summary
    if tool == "exec_command":  # Codex's summary is the call's arguments as JSON, the command line under cmd, or a line it may have cut
        try:
            cmd = json.loads(summary)["cmd"]
        except (ValueError, KeyError, TypeError):
            return False
    return isinstance(cmd, str) and reads_only(cmd)


def reads_only(line):
    """Whether every simple command of a shell line reads, as reads tells. A shell of SHELLS with a script is read by its
    script, unless the script word holds an expansion character in clear: the outer shell then makes the script from
    file names, and a file can be named `cat a;rm -rf build`."""
    simple = simple_commands(line)
    if not simple:
        return False
    if len(simple) == 1 and len(simple[0]) == 3 and simple[0][0] in SHELLS and simple[0][1] in ("-c", "-lc"):
        script = simple[0][2]
        return not any(c in script for c in EXPANSIONS) and reads_only(script.translate(UNMASK))
    return all(reads(words) for words in simple)


def reads(words):
    """Whether one simple command's words, as simple_commands gives them, only read: a command of QUIET_COMMANDS by its
    exact name and, for one with flags that write, only the flags listed for it and no word the shell may expand, as a
    file can be named as a flag. sed reads with -n and a script of SED_PRINT, and nothing else."""
    name, args = words[0], words[1:]
    if name not in QUIET_COMMANDS:
        return False
    flags = QUIET_COMMANDS[name]
    if flags is None:
        return True
    if any(c in w for w in args for c in EXPANSIONS):
        return False
    args = [w.translate(UNMASK) for w in args]
    if not all(flags.fullmatch(w) for w in args if w.startswith("-")):
        return False
    plain = [w for w in args if not w.startswith("-")]
    return name != "sed" or "-n" in args and bool(plain) and SED_PRINT.fullmatch(plain[0]) is not None


def simple_commands(line):
    """The words of each simple command of a shell line, or None for a line that holds more than this reads exactly:
    UNREAD, a quote with no pair, or an operator that is no separator and no redirection of NO_WRITE (a lone &, a
    redirection into a file, a heredoc, a subshell). It refuses instead of parsing harder. A quoted operator or
    expansion character stays masked in the words: one in clear is the shell's to expand. A comment's words read as
    words: reads takes none of them for a flag, as it refuses a # on a command with flags that write."""
    if UNREAD.search(line):
        return None
    out = [[]]
    for text in line.split("\n"):  # no quote spans lines here: one that does has no pair in its line
        lex = shlex.shlex(QUOTED.sub(lambda m: m.group().translate(MASK), text), posix=True, punctuation_chars=OPERATORS)
        lex.whitespace, lex.whitespace_split, lex.commenters = " \t", True, ""
        try:
            for t in lex:
                if t in SEPARATORS:
                    out.append([])
                elif t in NO_WRITE:
                    if next(lex, None) not in NO_WRITE[t]:
                        return None
                elif t and not t.strip(OPERATORS):
                    return None
                else:
                    out[-1].append(t)
        except ValueError:
            return None
        out.append([])
    return [words for words in out if words]


class Lines:
    """What Live derives from stored lines, kept between requests by raw_lines.key: a line's live items with its ordinal
    (parsed), and the value of each SQL expression over its JSON that a lookup asked for (values). A stored line's text
    never changes, so what is kept stays right as long as it is kept. Which lines a read needs, and each one's session,
    file, time and thread kind, still come from the store on every read. The items are shared: read-only, as assemble
    copies them into its events.

    The least recently used lines go once the text they came from weighs more than KEPT_BYTES, or once they are more than
    KEPT_LINES; a line that went is read again when a read needs it. Thread-safe: the store is read with the lock
    released, so two threads can read the same line at once, and either one's entry is right."""

    def __init__(self):
        self.lock, self.kept, self.weight = threading.Lock(), OrderedDict(), 0  # kept: key -> {name: value, "weight": n}

    def fetch(self, cur, keys, expr="json"):
        """{key: the value of SQL expression expr over the stored line} for the lines keys: their text by default. One query
        per FETCH_KEYS keys: list_contains costs each stored line the list's length, and a long list runs the store past its
        memory limit. A batch whose text still runs it past the limit (large lines) is read again in two halves, down to
        one key."""
        keys = list(keys)
        out = {}
        for i in range(0, len(keys), FETCH_KEYS):
            out |= self.fetch_batch(cur, keys[i:i + FETCH_KEYS], expr)
        return out

    def fetch_batch(self, cur, keys, expr):
        try:
            return dict(cur.execute(f"SELECT key, {expr} FROM raw_lines WHERE list_contains(?, key)", [keys]).fetchall())
        except duckdb.OutOfMemoryException:
            if len(keys) == 1:
                raise
            half = len(keys) // 2
            return self.fetch_batch(cur, keys[:half], expr) | self.fetch_batch(cur, keys[half:], expr)

    def get(self, keys, name):
        """{key: its kept value of name} for those of keys that hold one."""
        out = {}
        with self.lock:
            for key in keys:
                e = self.kept.get(key)
                if e is not None and name in e:
                    out[key] = e[name]
                    self.kept.move_to_end(key)
        return out

    def put(self, name, values, weights=None):
        """Keep values ({key: its value of name}); weights: {key: the length of its text}, for a parsed line. Then drop the
        least recently used lines past the bounds."""
        with self.lock:
            for key, value in values.items():
                e = self.kept.get(key)
                if e is None:
                    e = self.kept[key] = {"weight": 0}
                else:
                    self.kept.move_to_end(key)
                e[name] = value
                w = (weights or {}).get(key, 0)
                if w > e["weight"]:
                    self.weight += w - e["weight"]
                    e["weight"] = w
            while self.kept and (self.weight > KEPT_BYTES or len(self.kept) > KEPT_LINES):
                self.weight -= self.kept.popitem(last=False)[1]["weight"]

    def parsed(self, cur, rows):
        """(items, ordinal) of each row (key, file, ts, subagent, source, json): its source's live_items of the line and
        the line's ordinal when that is an integer. None for a row of no known source, or whose text is no JSON object. A
        row's json is its stored text, or None: the text of the rows with none that are not kept is read on cur, in one
        query."""
        out = self.get([r[0] for r in rows], "parsed")
        todo, texts = {}, {}  # todo: key -> its source, for the rows not kept
        for key, _, _, _, source, text in rows:
            src = store.SOURCES.get(source or "claude")
            if key not in out and src is not None:
                todo[key] = src
                if text is not None:
                    texts[key] = text
        missing = [key for key in todo if key not in texts]
        if missing:
            texts |= self.fetch(cur, missing)
        new = {key: derive(texts[key], src) for key, src in todo.items() if texts.get(key) is not None}
        self.put("parsed", new, {key: len(texts[key]) for key in new})
        out |= new
        return [out.get(r[0]) for r in rows]

    def values(self, cur, keys, expr):
        """{key: the value of SQL expression expr over the line's JSON} for the lines keys, read on cur for the lines whose
        value is not kept. The text is not kept for it."""
        out = self.get(keys, expr)
        missing = [key for key in keys if key not in out]
        if missing:
            got = self.fetch(cur, missing, expr)
            self.put(expr, got)
            out |= got
        return out


def derive(text, src):
    """(items, ordinal) of a stored line's text, as Lines.parsed gives them, or None for text that is no JSON object."""
    try:
        d = json.loads(text)
    except ValueError:
        return None
    if not isinstance(d, dict):
        return None
    ordinal = d.get("ordinal")
    return tuple(src.live_items(d)), ordinal if isinstance(ordinal, int) else None


# The raw_lines r of a list of sessions, its one parameter. A semi-join: list_contains runs on every stored line, and took
# about four times the CPU on a store of 3 million lines, for reads that local tools repeat every 2 seconds.
OF_SESSIONS = "r.session_id IN (SELECT unnest(CAST(? AS VARCHAR[])))"
FORK_START = "try_cast(json_extract_string(json, '$.payload.subagent_history_start_ordinal') AS BIGINT)"


def forked(cur, sids, lines=None):
    """{thread: first line of its own} for the forked Codex subagent threads of the sessions sids: the lines of such a
    thread below its subagent_history_start_ordinal copy the parent's history, in whichever file they are stored. A
    thread's lowest start among its session_meta lines counts; one with none is no fork. lines: the Lines that keeps
    each line's start."""
    if not sids:
        return {}
    rows = cur.execute(f"""SELECT r.key, split_part(r.key, ':', 2) FROM raw_lines r
        WHERE {OF_SESSIONS} AND r.subagent AND r.type = 'session_meta' AND r.parsed AND starts_with(r.key, 'codex:')""",
                       [list(sids)]).fetchall()
    starts = (Lines() if lines is None else lines).values(cur, [key for key, _ in rows], FORK_START)
    out = {}
    for key, thread in rows:
        start = starts.get(key)
        if start is not None:
            out[thread] = min(out.get(thread, start), start)
    return out


def assemble(rows, copied=None, lines=None, cur=None):
    """Events in line order from raw rows (key, file, ts, subagent, source, json), json the line's stored text or None:
    each line's items come from `lines` (a Lines; a new one by default), which reads the text of a line it does not keep
    on cursor cur. A tool use and its result become one tool event; requests are left out, as the page shows none. A
    tool event is long when its input sets a timeout above LONG; a background call is not, as it returns at once. Lines of a subagent thread of `copied` (as forked tells) below
    its first line of its own give no event. A prompt or reply item with join (Grok's chunks) adds its text, after the
    join text, to its lane's newest event when that is a joining one of the same kind; a turn start between them does
    not part them. An item with a group joins its group's event wherever that is, and the event's key is the group's
    (group_key), so a later query that reads the same group sends the event again under the same key. A joined event's
    text is trimmed once whole, as other sources' prompts and replies are, and one with no text left is dropped.
    Returns (events, results), where results maps a tool id to its result item when the use is not among the rows."""
    events, tools, results, joins = [], {}, {}, {}  # joins: lane -> its newest event when that can take a chunk
    joined, groups = [], {}  # groups: group key -> its event
    for (key, path, ts, sub, source, _), got in zip(rows, (Lines() if lines is None else lines).parsed(cur, rows)):
        if got is None:
            continue
        items, ordinal = got
        lane = lane_of(path, source) if sub else None
        if copied and lane in copied and ordinal is not None and ordinal < copied[lane]:
            continue
        t = parse_ts(ts)
        for i, it in enumerate(items):
            k = it["k"]
            if k not in ("request", "agent", "turn_start"):
                prev, joins[lane] = joins.get(lane), None
                if "join" in it:
                    gk = group_key(it, lane)
                    if gk is not None:  # a grouped event takes only its group's chunks
                        if gk in groups:
                            groups[gk]["text"] += it["join"] + it["text"]
                            continue
                        ev = groups[gk] = {x: v for x, v in it.items() if x not in ("join", "group")} | dict(
                            key=gk, ts=t, lane=lane, since=parse_ts(it.get("since")))
                    elif prev is not None and prev["k"] == k:
                        prev["text"] += it["join"] + it["text"]
                        joins[lane] = prev
                        continue
                    else:
                        joins[lane] = ev = {x: v for x, v in it.items() if x not in ("join", "group", "since")} | dict(
                            key=f"{key}#{i}", ts=t, lane=lane)
                    events.append(ev)
                    joined.append(ev)
                    continue
            if k == "tool_use":
                ev = dict(key=f"{key}#{i}", k="tool", ts=t, lane=lane, id=it["id"], tool=it["tool"], summary=it["summary"],
                          description=it.get("description"), start=t, end=None, failed=False, error=None, output=None, agent=None,
                          long=(it.get("timeout") or 0) > LONG.total_seconds() * 1000)
                if it["id"] in results:
                    finish(ev, results.pop(it["id"]))
                tools[it["id"]] = ev
                events.append(ev)
            elif k == "tool_result":
                r = dict(it, ts=t, key=f"{key}#{i}", lane=lane)
                if it["id"] in tools:
                    finish(tools[it["id"]], r)
                else:
                    results[it["id"]] = r
            elif k not in ("request", "agent"):
                events.append(dict(it, key=f"{key}#{i}", ts=t, lane=lane))
    if rows and source_of(rows[0][4]).turns:
        close_interrupted(events, interrupt_cut(events))
    empty = set()
    for ev in joined:
        ev["text"] = ev["text"].strip()
        if not ev["text"]:
            empty.add(id(ev))
    return [e for e in events if id(e) not in empty] if empty else events, results


INTERRUPTED = "Interrupted: its turn was cancelled"  # the error of a call a cancelled turn left open


def interrupt_cut(events):
    """{lane: the time of its newest interrupt} among events (None is the main thread)."""
    cut = {}
    for e in events:
        if e["k"] == "interrupt" and e["ts"]:
            cut[e["lane"]] = max(cut.get(e["lane"]) or e["ts"], e["ts"])
    return cut


def close_interrupted(events, cut):
    """For a source with turn marks (Grok, Codex): a tool event with no result that started before an interrupt of its
    thread (cut, from interrupt_cut) ended at it, failed with INTERRUPTED, as a Claude Code call the user interrupted
    does: a cancelled turn's open call is no running call, in the state and on the page."""
    for e in events:
        lane = e.get("lane")
        if e["k"] == "tool" and e["end"] is None and e["start"] and lane in cut and e["start"] <= cut[lane]:
            e.update(end=cut[lane], failed=True, error=INTERRUPTED)


def group_key(it, lane):
    """The key of the joined event live item it belongs to, the same in every query, or None for an item with no group:
    its group, in its lane."""
    group = it.get("group")
    return None if group is None else group if lane is None else f"{group}@{lane}"


def head_rows(cur, sid, rows, events):
    """The lines before the rows that hold the head of a joined event among the events: chunks of its group from before
    the rows' first line (a reply whose model call began earlier). Read from the group's earliest time (since)."""
    first = parse_ts(rows[0][2]) if rows else None
    want = {e["key"]: e["since"] for e in events if e.get("since") and first and e["since"] < first}
    if not want:
        return []
    seen, out = {r[0] for r in rows}, []
    for row in cur.execute(f"""SELECT {ROW_COLS} FROM {ROW_FROM} WHERE r.session_id = ? AND r.ts >= ? AND r.ts <= ? AND r.parsed
            ORDER BY r.ts, r.file, r.line_no""", [sid, iso(min(want.values())), rows[0][2]]).fetchall():
        key, path, _, sub, source, text = row
        src = store.SOURCES.get(source)
        if key in seen or src is None:
            continue
        try:
            d = json.loads(text)
        except ValueError:
            continue
        lane = lane_of(path, source) if sub else None
        if isinstance(d, dict) and any(group_key(it, lane) in want for it in src.live_items(d) if "join" in it):
            out.append(row)
    return out


def inner_call(r):
    """The finished tool event of result r: a Codex item that no call has the id of, such as a command an exec script
    ran (failed) or a delegation it ran, with its tool and input. It is no pending call, so it moves no state."""
    failed = r["error"] is not None
    return dict(key=r["key"], k="tool", ts=r["ts"], lane=r["lane"], id=r["id"], tool=r["tool"], summary=r["summary"], description=None,
                start=r["ts"], end=r["ts"], failed=failed, error=r["error"][:ERROR_CAP] if failed else None,
                output=r.get("output") or None, agent=None, long=False)


def finish(ev, r):
    """Give tool event ev its result r. A failure wins over an earlier plain result: Codex marks failures separately."""
    ev["end"] = ev["end"] or r["ts"]
    if r.get("error") is not None:
        ev["failed"], ev["error"] = True, r["error"][:ERROR_CAP]
    if r.get("output"):
        ev["output"] = r["output"]
    ev["agent"] = ev["agent"] or r.get("agent")


def state(events, now, source, last, closed=False):
    """One session's state from its events (in order), now, its source, its newest line's time and whether its
    transcript shows it closed. kind: ended, idle, wait (likely waiting for approval), tool, thinking or you (your turn).
    long: the running call is a long one, which never turns into a wait. A call a cancelled turn left open is no running
    call: assemble ends it (close_interrupted)."""
    def st(kind, since, tool=None, inferred=False, long=False):
        return dict(kind=kind, tool=tool, since=iso(since), inferred=inferred, long=long)
    if closed:  # the close line has no time of its own
        return st("ended", last)
    if last is None or now - last > IDLE:
        return st("idle", last)
    pending = [e for e in events if e["k"] == "tool" and e["end"] is None]  # assemble ended a cancelled turn's open calls
    if pending:  # a likely approval wait, the oldest first, else the newest call: a newer call in a subagent hides no wait
        waits = [e for e in pending if e["tool"] in APPROVAL_TOOLS and not e["long"] and e["start"] is not None and now - e["start"] > APPROVAL]
        if waits:
            p = min(waits, key=lambda e: e["start"])
            return st("wait", p["start"], p["tool"], inferred=True)
        p = max(pending, key=lambda e: e["start"] or now)
        return st("tool", p["start"], p["tool"], long=p["long"])
    main = [e for e in events if e["lane"] is None]  # a subagent's turn or reply says nothing of the main thread's
    if source_of(source).turns:  # the source writes each turn's start and end
        turns = [e for e in main if e["k"] in ("turn_start", "turn_end")]
        if turns and turns[-1]["k"] == "turn_start":
            return st("thinking", turns[-1]["ts"])
        kind, since, inferred = "you", turns[-1]["ts"] if turns else last, False
    else:  # Claude Code: whatever happened last among the prompts, replies, interruptions and tool results.
        marks = turn_marks(main)
        if not marks:
            kind, since, inferred = "you", last, False
        else:
            t, k = max(marks, key=lambda m: m[0])
            kind, since, inferred = ("thinking", t, True) if k in ("prompt", "result") else ("you", t, False)
    if kind == "you":  # a subagent at work, with evidence newer than the main thread's, keeps the session working
        worked = subagent_work(events, source, newest(main))
        if worked:
            return st("thinking", worked, inferred=True)
    return st(kind, since, inferred=inferred)


def turn_marks(events):
    """(time, kind) of what a Claude Code thread did: prompt, reply, interrupt, and the result of a tool call."""
    marks = [(e["ts"], e["k"]) for e in events if e["k"] in ("prompt", "reply", "interrupt") and e["ts"]]
    return marks + [(e["end"], "result") for e in events if e["k"] == "tool" and e["end"]]


def newest(events):
    """The time of the newest of events: a tool call counts from its result when it has one."""
    times = [(e["end"] if e["k"] == "tool" else None) or e["ts"] for e in events]
    return max((t for t in times if t), default=None)


def subagent_work(events, source, since):
    """The time of the newest evidence of a subagent at work that is newer than `since`, or None. At work: for a source
    that writes turn marks (Source.turns, as Codex) the lane's newest turn mark is a turn start; for Claude Code its
    newest event is a finished tool call, as the reply that follows has not come."""
    marked = source_of(source).turns
    worked = []
    for lane in {e["lane"] for e in events if e["lane"]}:
        mine = [e for e in events if e["lane"] == lane]
        if marked:
            turns = [e for e in mine if e["k"] in ("turn_start", "turn_end")]
            at_work = bool(turns) and turns[-1]["k"] == "turn_start"
        else:
            marks = turn_marks(mine)
            at_work = bool(marks) and max(marks, key=lambda m: m[0])[1] == "result"
        t = newest(mine)
        if at_work and t and (since is None or t > since):
            worked.append(t)
    return max(worked, default=None)


def closed(cur, sids):
    """The sessions among sids whose transcript shows they closed: their source's close line (Source.close_type) comes
    after the last timed line of the main file that wrote last. A timed close line (Grok's session_end) is after when no
    line is newer: lines of the same time follow it, as the stop hook Grok runs as it exits. A source with no close
    line never has one."""
    kinds = [f"{name}:{src.close_type}" for name, src in store.SOURCES.items() if src.close_type]
    if not sids or not kinds:
        return set()
    return {r[0] for r in cur.execute(f"""SELECT session_id FROM (
            SELECT r.session_id, r.file, max(r.ts) AS ts, coalesce(
              max(r.ts) FILTER (WHERE close) >= max(r.ts),
              max(r.line_no) FILTER (WHERE close) > max(r.line_no) FILTER (WHERE r.ts IS NOT NULL), false) AS closed
            FROM (SELECT r.*, list_contains(?, coalesce(f.source, 'claude') || ':' || r.type) AS close
                  FROM raw_lines r LEFT JOIN files f ON f.path = r.file
                  WHERE {OF_SESSIONS} AND r.parsed AND NOT r.subagent) r GROUP BY 1, 2)
        GROUP BY 1 HAVING arg_max(closed, ts)""", [kinds, list(sids)]).fetchall()}


ROW_COLS = "r.key, r.file, r.ts, r.subagent, coalesce(f.source, 'claude'), r.json"
KEY_COLS = "r.key, r.file, r.ts, r.subagent, coalesce(f.source, 'claude'), NULL"  # ROW_COLS without the text: Lines reads it
ROW_FROM = "raw_lines r LEFT JOIN files f ON f.path = r.file"


def window_of(model, events, prices):
    """The context window: what Codex states at the turn's start, else prices.json for the model."""
    for e in reversed(events):
        if e["k"] == "turn_start" and e.get("window"):
            return e["window"]
    return (prices.get(model) or {}).get("context")


def figures(cur, sids, prices):
    """Per session: cost, requests, the newest main-thread request (model and context), tool calls and errors."""
    if not sids:
        return {}
    pcte, pparams = metrics.price_cte(prices)
    out = {sid: dict(cost=None, requests=0, model=None, context=None, cache_read=None, tools=0, errors=0) for sid in sids}
    for r in metrics.rows(cur, f"""{metrics.requests_cte(pcte, "list_contains(?, r.session_id)")}
            SELECT session_id, sum(cost) AS cost, count(*) AS requests,
              sum(cache_read) / nullif(sum(input + cache_read + cache_5m + cache_1h), 0) AS cache_read,
              arg_max(model, ts) FILTER (WHERE NOT subagent) AS model,
              arg_max_null({metrics.context_of()}, ts) FILTER (WHERE NOT subagent) AS context  -- the newest's, unknown or not
            FROM rq GROUP BY 1""", pparams + [list(sids)]):
        out[r.pop("session_id")].update(r)
    for sid, n, err in cur.execute("""SELECT session_id, count(*), count(*) FILTER (WHERE is_error) FROM tool_calls
            WHERE list_contains(?, session_id) GROUP BY 1""", [list(sids)]).fetchall():
        out[sid].update(tools=n, errors=err)
    return out


def sessions(cur, project="", source="", automated=False, now=None, prices=None, text=False, lines=None, with_agents=False):
    """/api/live: sessions with a line in the last ACTIVE, newest first, each with its title, start (first_ts), state,
    and figures. lines: the Lines that keeps what was read of the lines (a new one by default). with_agents: each session
    also holds its agents and agents_more (agents()); without it, nothing of them is read."""
    now = now or now_utc()
    prices = metrics.load_prices() if prices is None else prices
    lines = Lines() if lines is None else lines
    where, params = metrics.scope(project, automated, source)
    since = (now - ACTIVE).astimezone(timezone.utc).replace(tzinfo=None)
    info = metrics.rows(cur, f"""SELECT {INFO_COLS} FROM sessions s
        WHERE s.last_ts >= ? AND {where} ORDER BY s.last_ts DESC""", [since] + params)
    out = entries(cur, info, now, prices, text, lines, with_agents)
    return dict(now=iso(now), sessions=out, newest=None if out else newest_session(cur, where, params))


INFO_COLS = "s.session_id, s.project, s.source, s.git_branch, s.first_ts, s.last_ts"  # the sessions columns entries takes


def entries(cur, info, now, prices, text, lines, with_agents=False):
    """The /api/live entry of each session row of info (INFO_COLS), in its order: title, state and figures."""
    sids = [s["session_id"] for s in info]
    rows = recent(cur, sids, lines)
    figs = figures(cur, sids, prices)
    found = titles.titles(cur, sids, prompts=text)
    ended = closed(cur, sids)
    copied = forked(cur, sids, lines)
    events = {sid: assemble(rows.get(sid, []), copied, lines, cur)[0] for sid in sids}
    told = agents(cur, {s["session_id"]: s["source"] for s in info}, rows, events, now, prices) if with_agents else {}
    out = []
    for s in info:
        sid = s["session_id"]
        last = aware(s["last_ts"])
        f = figs[sid]
        out.append(dict(session_id=sid, **title_of(found, sid), project=s["project"], source=s["source"], branch=s["git_branch"],
                        first_ts=iso(aware(s["first_ts"])), last_ts=iso(last), state=state(events[sid], now, s["source"], last, sid in ended),
                        window=window_of(f["model"], events[sid], prices), **f))
        if with_agents:
            out[-1]["agents"], out[-1]["agents_more"] = told[sid]
    return out


AGENT_IDS = 200  # the session ids one /api/agents request may name, at most
SESSION_ID = re.compile(r"[0-9A-Za-z_-]{1,128}")  # a session id as every source writes one (a UUID)
DELEGATE_START = timedelta(seconds=60)  # a delegated session starts this soon after its delegation call, at most


def by_id(cur, sids, now=None, prices=None, lines=None):
    """/api/agents: the /api/live entry of each session of sids the store knows, whatever its age or project, newest line
    first, each with parent_session (parents). Never with text. Raises ValueError for more than AGENT_IDS ids or one
    that is not a SESSION_ID."""
    sids = list(dict.fromkeys(sids))
    if len(sids) > AGENT_IDS:
        raise ValueError(f"at most {AGENT_IDS} sessions")
    bad = next((sid for sid in sids if not SESSION_ID.fullmatch(sid)), None)
    if bad is not None:  # an empty id is malformed too
        raise ValueError(f"malformed session id: {bad[:40]!r}")
    now = now or now_utc()
    prices = metrics.load_prices() if prices is None else prices
    info = metrics.rows(cur, f"SELECT {INFO_COLS} FROM sessions s WHERE list_contains(?, s.session_id) ORDER BY s.last_ts DESC",
                        [sids]) if sids else []
    out = entries(cur, info, now, prices, False, Lines() if lines is None else lines)
    found = parents(cur, [s["session_id"] for s in out])
    return dict(now=iso(now), sessions=[s | dict(parent_session=found.get(s["session_id"])) for s in out])


def parents(cur, sids):
    """{session_id: the session whose delegation call started it} for the sessions of sids whose start is tied to one call.
    T3 Code names the session a delegation starts with the call's title (its custom title) and names no session id
    anywhere the store reads, so a call and a session are tied when the session's custom title is the call's description,
    it started within DELEGATE_START after the call, and neither the call nor the session has another such match. Only a
    call T3 Code answered with a task status counts: a call declined before dispatch started no session."""
    if not sids:
        return {}
    return dict(cur.execute("""WITH c AS (
            SELECT d.call_id, d.session_id AS parent, s.session_id AS child FROM spawns d
            JOIN session_titles t ON left(t.custom, ?) = d.description
            JOIN sessions s ON s.session_id = t.session_id AND s.first_ts BETWEEN d.start_ts AND d.start_ts + ?
            WHERE d.kind = 'delegation' AND d.status IS NOT NULL AND s.session_id <> d.session_id
              AND d.description IN (SELECT left(custom, ?) FROM session_titles WHERE list_contains(?, session_id)))
        SELECT child, any_value(parent) FROM c WHERE list_contains(?, child) GROUP BY child
        HAVING count(*) = 1 AND any_value(call_id) IN (SELECT call_id FROM c GROUP BY 1 HAVING count(*) = 1)""",
                            [store.SPAWN_TEXT, DELEGATE_START, store.SPAWN_TEXT, list(sids), list(sids)]).fetchall())


WAITING = ("wait", "you")  # the states that wait on the user: a likely approval wait, and your turn


def states(cur, now=None, automated=False, lines=None):
    """The active sessions over every project and source, automated ones left out unless automated:
    [{session_id, project, source, state}], state the kind sessions() gives the same session at the same time. Names and
    kinds only: no title, figure or text is read. lines: as sessions takes it."""
    now = now or now_utc()
    lines = Lines() if lines is None else lines
    where, params = metrics.scope("", automated, "")
    since = (now - ACTIVE).astimezone(timezone.utc).replace(tzinfo=None)
    info = cur.execute(f"SELECT s.session_id, s.project, s.source, s.last_ts FROM sessions s WHERE s.last_ts >= ? AND {where}",
                       [since] + params).fetchall()
    sids = [r[0] for r in info]
    rows, ended, copied = recent(cur, sids, lines), closed(cur, sids), forked(cur, sids, lines)
    return [dict(session_id=sid, project=project, source=source,
                 state=state(assemble(rows.get(sid, []), copied, lines, cur)[0], now, source, aware(last), sid in ended)["kind"])
            for sid, project, source, last in info]


def waiting(cur, now=None, lines=None):
    """How many active sessions wait on the user (a state in WAITING), over every project and source, automated sessions
    left out: the nav's Live badge. lines: as sessions takes it."""
    return sum(s["state"] in WAITING for s in states(cur, now, lines=lines))


def title_of(found, sid):
    """The title and title_from fields of session sid, from titles.titles."""
    title, origin = found.get(sid, (None, None))
    return dict(title=title, title_from=origin)


def turn_mark_rows(cur, sids, turns, starts=False, before=None, lines=None):
    """The newest turn start and the newest turn end of each file of the sessions sids, as the store.Turns `turns` tells
    them, in recent's row shape. starts: the turn starts only; before: only lines before that time. The candidates are
    picked by their columns; for marks that share one raw type, each one's value at the path comes from `lines` (a
    Lines; a new one by default), so a line's JSON is read once. The newest is the one with the latest time, then the
    highest line number."""
    marks = set(turns.start if starts else turns.start + turns.end)
    where, params = ("r.type = ?", [turns.type]) if turns.path else ("list_contains(?, r.type)", [list(marks)])
    rows = cur.execute(f"""SELECT r.session_id, {KEY_COLS}, r.line_no, r.type FROM {ROW_FROM}
            WHERE {OF_SESSIONS} AND r.ts IS NOT NULL AND r.parsed AND {where} AND (CAST(? AS VARCHAR) IS NULL OR r.ts < ?)""",
                       [list(sids)] + params + [before, before]).fetchall()
    if turns.path:  # the marks share one raw type: the value at the path tells them
        value = (Lines() if lines is None else lines).values(cur, [r[1] for r in rows], f"json_extract_string(json, '{turns.path}')")
    else:
        value = {r[1]: r[8] for r in rows}
    newest = {}  # (session, file, whether a start) -> its newest row
    for r in rows:
        v = value.get(r[1])
        if v in marks:
            part = (r[0], r[2], v in turns.start)
            if part not in newest or (r[3], r[7]) > (newest[part][3], newest[part][7]):
                newest[part] = r[:8]
    return list(newest.values())


def recent(cur, sids, lines=None):
    """The newest STATE_LINES lines of each session's main thread and, apart, of its subagents, in line order: enough to
    tell what it is doing now, and subagent traffic never pushes the main thread out. For a source that writes turn
    marks (Source.turns, as Codex), the newest turn mark of a session's main thread and of each of its subagent files is
    read too, whatever its age: a long turn still reads thinking, and a subagent in one still counts as at work. So is
    the newest turn start, which states the window. The rows carry no text: they are picked without reading any, and
    `lines` (a Lines; a new one by default) reads, in one query, the text of those it does not keep, for assemble."""
    lines = Lines() if lines is None else lines
    out = {}
    if sids:
        rows = cur.execute(f"""SELECT r.session_id, {KEY_COLS}, r.line_no FROM {ROW_FROM}
                WHERE {OF_SESSIONS} AND r.ts IS NOT NULL AND r.parsed
                QUALIFY row_number() OVER (PARTITION BY r.session_id, r.subagent ORDER BY r.ts DESC, r.file, r.line_no DESC) <= {STATE_LINES}""",
                           [sids]).fetchall()
        for src in store.SOURCES.values():
            if src.turns:
                rows += turn_mark_rows(cur, sids, src.turns, lines=lines)
        seen = set()
        for row in sorted(rows, key=lambda r: (r[0], r[3], r[2], r[7])):
            if row[1] not in seen:  # a turn mark can be among the newest lines already
                seen.add(row[1])
                out.setdefault(row[0], []).append(row[1:7])
        lines.parsed(cur, [r for rs in out.values() for r in rs])
    return out


def newest_session(cur, where, params):
    """For the empty state: the session in scope that wrote last, or None."""
    r = metrics.rows(cur, f"SELECT s.session_id, s.project, s.last_ts FROM sessions s WHERE {where} AND s.last_ts IS NOT NULL "
                          "ORDER BY s.last_ts DESC LIMIT 1", params)
    return dict(r[0], last_ts=metrics.iso(r[0]["last_ts"])) if r else None


def session(cur, sid, after="", text=False, now=None, prices=None, lines=None):
    """/api/live/session: one session's events after cursor `after` (a line timestamp; '' for the newest FIRST_LOAD),
    its state, its figures and those of its subagent lanes. None for an unknown session. Raises ValueError for a
    malformed cursor. lines: as sessions takes it; the lines read here with their text are kept in it too.

    A catch-up reads the lines from OVERLAP before the cursor, as a line can be stored after a later-stamped one; the
    page keeps one copy of each event by its key. A subagent's events carry its lane id, and the call that started it
    names it in agent: the page groups them."""
    now = now or now_utc()
    prices = metrics.load_prices() if prices is None else prices
    lines = Lines() if lines is None else lines
    if after and parse_ts(after) is None:
        raise ValueError(f"bad cursor: {after}")
    info = metrics.rows(cur, "SELECT session_id, project, source, git_branch, last_ts FROM sessions WHERE session_id = ?", [sid])
    if not info:
        return None
    s = info[0]
    if after:
        rows = cur.execute(f"""SELECT {KEY_COLS} FROM {ROW_FROM} WHERE r.session_id = ? AND r.ts >= ? AND r.parsed
            ORDER BY r.ts, r.file, r.line_no""", [sid, iso(parse_ts(after) - OVERLAP)]).fetchall()
        more = False
    else:
        rows = cur.execute(f"""SELECT * FROM (SELECT {KEY_COLS}, r.line_no FROM {ROW_FROM}
            WHERE r.session_id = ? AND r.ts IS NOT NULL AND r.parsed ORDER BY r.ts DESC, r.file, r.line_no DESC LIMIT ?)
            ORDER BY 3, 2, 7""", [sid, FIRST_LINES + 1]).fetchall()
        more = len(rows) > FIRST_LINES
        rows = [r[:6] for r in rows[-FIRST_LINES:]]
    rows = with_text(cur, sid, rows)
    copied = forked(cur, [sid], lines)
    events, results = assemble(rows, copied, lines, cur)
    window = rows[0][2] if rows else None  # where the rows start, for the lookup of earlier uses
    heads = head_rows(cur, sid, rows, events)
    if heads:  # a reply begun before the rows: sent whole, under the key an earlier poll gave it. The heads are only its
        rows = heads + rows  # chunks, so they change that event alone; the uses before the window are still looked up.
        events, results = assemble(rows, copied, lines, cur)
    started = started_by(rows, events)
    started |= spawned(cur, sid, rows, events, started)
    missing = set(results) | (set(started) - {e["id"] for e in events if e["k"] == "tool"})
    if missing:  # calls that came before the rows: send them again, finished or naming the subagent they started
        uses, _ = assemble(earlier_uses(cur, sid, window, list(missing)), copied, lines, cur)
        for ev in uses:
            if ev["k"] == "tool" and ev["id"] in missing:
                if ev["id"] in results:
                    finish(ev, results.pop(ev["id"]))
                events.append(ev)
        events += [inner_call(r) for r in results.values() if r.get("tool")]
        events.sort(key=lambda e: (e["ts"] or now))
    if after:  # calls an earlier poll sent open that an interrupt in the window ends: sent again, ended
        cut = interrupt_cut(events) if source_of(s["source"]).turns else {}
        shown = {e["id"] for e in events if e["k"] == "tool"}
        ended = [e for e in open_before(cur, sid, s["source"], window, cut, copied, lines) if e["id"] not in shown]
        if ended:
            events = sorted(events + ended, key=lambda e: (e["ts"] or now))
    for ev in events:
        if ev["k"] == "tool" and ev["id"] in started:
            ev["agent"] = ev["agent"] or started[ev["id"]]
    if len(events) > FIRST_LOAD and not after:
        events, more = events[-FIRST_LOAD:], True
    last = aware(s["last_ts"])
    cursor = max((r[2] for r in rows if r[2]), default=after or None)
    f = figures(cur, [sid], prices)[sid]
    # The state and the window from the session's newest lines, as the active list reads them: a catch-up's rows can
    # hold no turn start, and a first load's are a different set.
    now_events = assemble(recent(cur, [sid], lines).get(sid, []), copied, lines, cur)[0]
    return dict(session_id=sid, **title_of(titles.titles(cur, [sid], prompts=text), sid), project=s["project"], source=s["source"], branch=s["git_branch"], last_ts=iso(last),
                now=iso(now), cursor=cursor, truncated=more,
                state=state(now_events, now, s["source"], last, sid in closed(cur, [sid])),
                events=[public(e, text) for e in events], lanes=lanes(cur, sid, prices),
                window=window_of(f["model"], now_events, prices), compactions=compactions(cur, sid),
                pulse=pulse(cur, sid, now), **f)


def with_text(cur, sid, rows):
    """The session's rows, in time order and picked with KEY_COLS, with their text. Read apart from the query that orders
    them: a sort holds all it carries in memory, and the text of a session with large lines runs the store past its limit."""
    if not rows:
        return []
    texts = dict(cur.execute("SELECT key, json FROM raw_lines WHERE session_id = ? AND ts >= ? AND parsed", [sid, rows[0][2]]).fetchall())
    return [(*r[:5], texts[r[0]]) for r in rows if r[0] in texts]


def open_before(cur, sid, source, before, cut, copied, lines=None):
    """The tool events an interrupt in a catch-up's window (cut, from interrupt_cut) ends whose calls started before the
    window (before): an earlier poll sent them open, so they are sent again, ended. Read from the lines between the
    newest turn start before the window and the window. Only a source with turn marks has such an interrupt. lines: as
    sessions takes it."""
    turns = source_of(source).turns
    if not cut or not before or not turns:
        return []
    starts = [r[3] for r in turn_mark_rows(cur, [sid], turns, starts=True, before=before, lines=lines)]
    if not starts:
        return []
    rows = with_text(cur, sid, cur.execute(f"""SELECT {KEY_COLS} FROM {ROW_FROM} WHERE r.session_id = ? AND r.ts >= ? AND r.ts < ? AND r.parsed
        ORDER BY r.ts, r.file, r.line_no""", [sid, min(starts), before]).fetchall())
    evs = [e for e in assemble(rows, copied, lines, cur)[0] if e["k"] == "tool" and e["end"] is None]
    close_interrupted(evs, cut)
    return [e for e in evs if e["end"] is not None]


def earlier_uses(cur, sid, before, ids):
    """The lines before `before` that hold the tool uses ids."""
    return cur.execute(f"""SELECT {ROW_COLS} FROM {ROW_FROM} WHERE r.session_id = ? AND r.ts < ? AND r.parsed
        AND list_bool_or(list_transform(?, lambda x: contains(r.json, x))) ORDER BY r.ts, r.file, r.line_no""", [sid, before, ids]).fetchall()


def public(e, text):
    """Event e as sent: times as ISO strings, and text only when asked for (counts otherwise). A tool event is quiet when
    it only reads: told here, as the active list sends no event."""
    out = {k: iso(v) if isinstance(v, datetime) else v for k, v in e.items() if k != "since"}  # since: for head_rows only
    if e["k"] in ("prompt", "reply"):
        out["words"] = len(e["text"].split())
        if not text:
            del out["text"]
    elif e["k"] == "tool":
        out["quiet"] = quiet(e["tool"], e["summary"])
        out["summary"] = tool_input(e, text)
        out["description"] = capped(e["description"], text)  # the label the agent gave the call: a shell call's row text
        output = e["output"] or ""
        out["chars"] = len(output)
        out["output"] = output[:TEXT_CAP] if text and e["end"] else None
        out["cut"] = bool(text and len(output) > TEXT_CAP)
    return out


def capped(s, text):
    """s as sent: whole with text, else cut to INPUT_CAP."""
    return s if text or s is None or len(s) <= INPUT_CAP else s[:INPUT_CAP] + "…"


def tool_input(e, text):
    """Tool event e's input as sent: whole with text; otherwise cut to INPUT_CAP, a subagent call's description standing
    in for its prompt."""
    return capped(e["description"] or "" if e["tool"] in PROMPT_TOOLS and not text else e["summary"], text)


def started_by(rows, events):
    """For the subagents among the rows that no call in events names yet: the id of the call that started each, mapped
    to the subagent's lane id. Claude Code's call result names a subagent only when it ends; at its start it writes
    agent-<id>.meta.json beside its lines, with that call's toolUseId. A source with spawn lines (Source.spawn) says it
    in an agent item: Codex writes a SubAgentActivity start item in the parent's transcript, with the call's id and the
    subagent's thread (CLI 0.156 and later)."""
    named = {e["agent"] for e in events if e["k"] == "tool" and e["agent"]}
    out, seen = {}, set()
    for _, path, _, sub, source, text in rows:
        src = store.SOURCES.get(source)
        if src is None:
            continue
        if src.spawn:
            if src.spawn[1] in text:
                for it in src.live_items(json.loads(text)):
                    if it["k"] == "agent":
                        out[it["id"]] = it["agent"]
            continue
        if not sub or path in seen or not path.endswith(".jsonl"):
            continue
        seen.add(path)
        lane = lane_of(path, source)
        if lane in named:
            continue
        try:
            with open(path[:-len(".jsonl")] + ".meta.json") as fh:
                tid = json.load(fh).get("toolUseId")
        except (OSError, ValueError, AttributeError):
            continue
        if isinstance(tid, str) and tid:
            out[tid] = lane
    return out


def spawned(cur, sid, rows, events, started):
    """The spawn calls of the subagent lanes among the rows that no call names yet, for a source with spawn lines
    (Source.spawn, as Codex), as started_by tells them: the spawn line of such a call (Codex's SubAgentActivity item)
    can be older than the rows, and in any thread of the session, as a subagent can spawn one."""
    named = set(started.values()) | {e["agent"] for e in events if e["k"] == "tool" and e["agent"]}
    by_source = {}  # source name -> its subagent lanes among the rows
    for _, path, _, sub, source, _ in rows:
        if sub and source in store.SOURCES and store.SOURCES[source].spawn:
            by_source.setdefault(source, set()).add(lane_of(path, source))
    out = {}
    for source, found in by_source.items():
        src, unnamed = store.SOURCES[source], sorted(found - named)
        if not unnamed:
            continue
        for (text,) in cur.execute("""SELECT json FROM raw_lines WHERE session_id = ? AND type = ? AND parsed
                AND contains(json, ?) AND list_bool_or(list_transform(?, lambda x: contains(json, x)))""",
                                   [sid, *src.spawn, unnamed]).fetchall():
            for it in src.live_items(json.loads(text)):
                if it["k"] == "agent" and it["agent"] in unnamed:
                    out[it["id"]] = it["agent"]
    return out


def lane_requests(cur, prices, where, params):
    """(session, lane, cost, model, first, last) per subagent lane with a request, of the requests where (over requests r)
    holds: the cost of its priced requests (None when none is), its newest request's model and its first and newest
    request's times. A request's lane is the one the store gave it (requests.lane)."""
    pcte, pparams = metrics.price_cte(prices)
    return cur.execute(f"""{metrics.requests_cte(pcte, f"{where} AND r.lane IS NOT NULL")}
        SELECT session_id, lane, sum(cost), last(model ORDER BY ts, message_id), min(ts), max(ts) FROM rq GROUP BY 1, 2""",
                       pparams + params).fetchall()


def lanes(cur, sid, prices):
    """Per subagent lane of the session with a request: its cost (None when no request of its is priced) and its newest
    request's model, keyed by the events' lane id."""
    return {lane: dict(cost=cost, model=model) for _, lane, cost, model, _, _ in lane_requests(cur, prices, "r.session_id = ?", [sid])}


def unheld_files(cur, sessions, rows, figs, starters):
    """{session: rows} of the subagent files started_by must read that the recent rows do not hold, in recent's row
    shape without text: those of the lanes with figures (figs) and no starting call in spawns (starters), for a source
    with no spawn lines (as Claude Code). The recent rows share STATE_LINES among a session's subagents, so a busier
    subagent's lines push out those of one that waits on a long call. One query, run only when such a lane exists."""
    lost = {}  # session -> its lanes to find
    for sid, source in sessions.items():
        src = store.SOURCES.get(source)
        if src is None or src.spawn:
            continue
        lanes = set(figs[sid]) - set(starters[sid]) - {lane_of(r[1], r[4]) for r in rows.get(sid, []) if r[3]}
        if lanes:
            lost[sid] = lanes
    out = {}
    if lost:
        for sid, path, source in cur.execute(f"""SELECT DISTINCT r.session_id, r.file, coalesce(f.source, 'claude') FROM {ROW_FROM}
                WHERE {OF_SESSIONS} AND r.subagent""", [list(lost)]).fetchall():
            if lane_of(path, source) in lost[sid]:
                out.setdefault(sid, []).append((None, path, None, True, source, None))
    return out


AGENTS_CAP = 200  # the agents one session's entry holds, at most
DELEGATION_OVER = timedelta(minutes=10)  # a delegation whose call returned this long ago is over (the Tree folds it)


def agents(cur, sessions, rows, events, now, prices):
    """{session: (its agents, how many more were left out)} for /api/live?agents=1. sessions: {id: source}; rows and
    events: each session's recent rows and their events, as sessions() reads them for the state.

    An agent is a subagent lane (kind agent) or a delegation call (kind delegation), with its parent: the lane that made
    its starting call, None for the main thread or a lane the entry does not hold. A lane's figures come from its calls
    and requests, its starting call from spawns, or, for a running Claude Code subagent no line names yet, from its
    meta.json (started_by), whether or not its lines are among the recent rows (unheld_files). Three grouped queries, and
    a fourth when a lane's file is not among the rows; no line's text is read. At most AGENTS_CAP per session: the unfinished
    first, then the finished, newest start first. A delegation whose call returned over DELEGATION_OVER ago ranks as
    finished, as the Tree folds it, whatever its status."""
    sids = list(sessions)
    if not sids:
        return {}
    figs = {sid: {} for sid in sids}  # session -> lane -> its figures

    def lane(sid, lid):
        return figs[sid].setdefault(lid, dict(tools=0, errors=0, cost=None, model=None, first=None, last=None, pending=False))

    for sid, lid, n, err, first, last, pending in cur.execute("""SELECT session_id, lane, count(*), count(*) FILTER (WHERE is_error),
            min(start_ts), max(coalesce(end_ts, start_ts)), bool_or(end_ts IS NULL) FROM tool_calls
            WHERE list_contains(?, session_id) AND lane IS NOT NULL GROUP BY 1, 2""", [sids]).fetchall():
        lane(sid, lid).update(tools=n, errors=err, first=first, last=last, pending=pending)
    for sid, lid, cost, model, first, last in lane_requests(cur, prices, "list_contains(?, r.session_id)", [sids]):
        f = lane(sid, lid)
        f.update(cost=cost, model=model, first=min(filter(None, (f["first"], first)), default=None),
                 last=max(filter(None, (f["last"], last)), default=None))
    calls = {sid: {} for sid in sids}  # session -> call id -> its spawns row with its call's end
    for r in metrics.rows(cur, """SELECT s.session_id, s.call_id, s.kind, s.lane, s.tool, s.description, coalesce(s.start_ts, t.start_ts) AS started,
            s.agent, s.provider, s.model, s.status, t.end_ts AS ended, coalesce(t.is_error, false) AS failed, t.tool_use_id IS NOT NULL AS called
            FROM spawns s LEFT JOIN tool_calls t ON t.tool_use_id = s.call_id WHERE list_contains(?, s.session_id)
            ORDER BY started NULLS FIRST, s.call_id""", [sids]):  # oldest first: a resumed subagent's newest call is its starter
        calls[r["session_id"]][r["call_id"]] = r
    starters = {sid: {r["agent"]: r for r in calls[sid].values() if r["kind"] == "subagent" and r["agent"]} for sid in sids}  # lane -> its starting call
    files = unheld_files(cur, sessions, rows, figs, starters)
    out = {}
    for sid, source in sessions.items():
        evs = events.get(sid, [])
        by_lane = {}
        for e in evs:
            if e["lane"]:
                by_lane.setdefault(e["lane"], []).append(e)
        starter = starters[sid]
        unnamed = [r for r in rows.get(sid, []) + files.get(sid, []) if r[3] and r[4] in store.SOURCES and not store.SOURCES[r[4]].spawn
                   and lane_of(r[1], r[4]) not in starter]
        tool_events = {e["id"]: e for e in evs if e["k"] == "tool"}
        for call, lid in started_by(unnamed, evs).items():
            r = calls[sid].get(call)
            starter.setdefault(lid, r or dict(lane=None, tool=None, description=None, call_id=call, called=False))
        found = []
        for lid in set(figs[sid]) | set(starter) | set(by_lane):
            f = figs[sid].get(lid) or lane(sid, lid)
            r = starter.get(lid)
            start, end = f["first"], f["last"]
            found.append(dict(id=lid, kind="agent", parent=r and r["lane"], name=(r and r["tool"]) or "Subagent",
                              description=r and r["description"],
                              status=subagent_status(source, by_lane.get(lid, []), r, tool_events, f, now),
                              start=iso(aware(start)), end=iso(aware(end)), tools=f["tools"], errors=f["errors"], cost=f["cost"],
                              model=f["model"], provider=None))
        for r in calls[sid].values():
            if r["kind"] == "delegation":
                found.append(dict(id=r["call_id"], kind="delegation", parent=r["lane"], name=r["tool"], description=r["description"],
                                  status=delegation_status(r), start=iso(aware(r["started"])), end=iso(aware(r["ended"])),
                                  tools=None, errors=None, cost=None, model=r["model"], provider=r["provider"]))
        for a in found:
            if a["description"] is not None:
                a["description"] = a["description"][:store.SPAWN_TEXT]
        found.sort(key=lambda a: a["start"] or "", reverse=True)  # ISO times sort as times
        found.sort(key=lambda a: a["status"] in ("done", "failed") or (  # stable: the unfinished first, each part newest first
            a["kind"] == "delegation" and a["end"] is not None and now - parse_ts(a["end"]) > DELEGATION_OVER))
        kept = found[:AGENTS_CAP]
        ids = {a["id"] for a in kept if a["kind"] == "agent"}
        for a in kept:
            if a["parent"] not in ids:
                a["parent"] = None
        out[sid] = (kept, len(found) - len(kept))
    return out


def subagent_status(source, evs, call, tool_events, f, now):
    """running or done, for a subagent lane: by its turn marks (evs: its events), else by its starting call (call: its
    spawns row, or None), else done once none of its calls is pending and its newest call or request (f: its figures) or
    event is older than IDLE."""
    if source_of(source).turns:
        marks = [e["k"] for e in evs if e["k"] in ("turn_start", "turn_end")]
        if marks:
            return "done" if marks[-1] == "turn_end" else "running"
    if call is not None:
        if call["called"]:
            return "running" if call["ended"] is None else "done"
        ev = tool_events.get(call["call_id"])
        if ev is not None:
            return "running" if ev["end"] is None else "done"
    last = max(filter(None, (aware(f["last"]), newest(evs))), default=None)
    return "running" if f["pending"] or (last is not None and now - last <= IDLE) else "done"


def delegation_status(r):
    """pending, failed, done or started, for a delegation's spawns row with its call's end: done only when its result
    stated the task completed; started otherwise, as nothing later says when the task ends."""
    if r["ended"] is None:
        return "pending"
    return "failed" if r["failed"] else "done" if r["status"] == "completed" else "started"


def compactions(cur, sid):
    """Every compaction of the session: when, and the context before it when the source says."""
    out = []
    where, params = store.compaction_filter("r.")
    for path, ts, source, text in cur.execute(f"""SELECT r.file, r.ts, coalesce(f.source, 'claude'), r.json FROM raw_lines r
            LEFT JOIN files f ON f.path = r.file WHERE r.session_id = ? AND r.parsed AND NOT r.subagent
            AND {where} ORDER BY r.ts""", [sid] + params).fetchall():
        for it in store.SOURCES[source].live_items(json.loads(text)):
            if it["k"] == "compaction":
                out.append(dict(ts=iso(parse_ts(ts)), pre=it["pre"]))
    return out


def pulse(cur, sid, now):
    """The session over the last PULSE, oldest first: the context of each main-thread request (metrics.context_of),
    with the last one before the span as its starting level, and each tool call that ended, subagents' included,
    with whether it failed. Nothing after `now` counts: it would fall past the pulse's end. Tokens per minute would count
    every cache reread as work; the context only grows with it."""
    naive = now.astimezone(timezone.utc).replace(tzinfo=None)
    start = naive - PULSE
    context = cur.execute(f"""SELECT ts, tokens FROM (
            SELECT ts, {metrics.context_of()} AS tokens, ts > ? AS inside,
              row_number() OVER (PARTITION BY ts > ? ORDER BY ts DESC) AS back
            FROM requests WHERE session_id = ? AND NOT subagent AND ts IS NOT NULL AND ts <= ?
              AND {metrics.context_of()} IS NOT NULL)
        WHERE inside OR back = 1 ORDER BY ts""", [start, start, sid, naive]).fetchall()  # an unknown context is no point
    ticks = cur.execute("""SELECT end_ts, coalesce(is_error, false) FROM tool_calls
        WHERE session_id = ? AND end_ts > ? AND end_ts <= ? ORDER BY end_ts""", [sid, start, naive]).fetchall()
    return dict(start=iso(aware(start)), end=iso(now), context=[dict(ts=iso(aware(ts)), tokens=n or 0) for ts, n in context],
                ticks=[dict(ts=iso(aware(ts)), failed=bool(bad)) for ts, bad in ticks])
