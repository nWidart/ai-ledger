"""Local app: owns the transcript store, keeps it current, serves the Live, Limits, Activity, Cost, Context and Errors pages.

Usage:
  ai-ledger            serve on http://127.0.0.1:8765 and open it in the browser (ingests at start and every 60 seconds, every
                       second while Live is open)
  ai-ledger ingest     ingest new transcript lines and /insights usage data once, then exit
  ai-ledger rebuild    regenerate the derived tables from the stored raw lines
"""
import argparse
import base64
import collections
import hashlib
import importlib.metadata
import json
import os
import re
import sys
import threading
import time
import webbrowser
from datetime import date, datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlsplit

import duckdb

from . import context, insights, limits, live, measure, metrics, models, prom, store, titles

HOST, PORT = "127.0.0.1", 8765  # PORT is the default; --port changes it
INTERVAL = 60
LIVE_INTERVAL = 1  # transcript ingest while a Live page is connected; usage data and limits stay on INTERVAL
KEEPALIVE = 15  # seconds between SSE comments, so a closed Live page is noticed
WEB = os.path.join(store.HERE, "web")  # the frontend build (npm run build in web/); not in git, CI builds it and the package ships it
# One app; it picks the page from the path. /insights is no page any more: the app redirects it to Activity's Judgments view.
PAGES = ("/usage", "/cost", "/models", "/context", "/errors", "/limits", "/insights", "/live", "/project")
WAITING_TTL = 15  # seconds the nav's waiting count is kept: every open page polls /api/status
# DuckDB's memory cap while serving. Its default, 80% of RAM, lets the cache of read pages grow toward the whole store over
# days, as pages and ingests touch new sessions; past this cap DuckDB evicts them, and a larger query spills to its temp files.
MEMORY_LIMIT = "512MB"
# DuckDB's threads per query while serving. Its default, one per core, gives each thread of a query its own buffers: on 16 cores
# one Models query needed over 256MB, and two pages loading at once, or a page during an ingest, ran out of MEMORY_LIMIT.
# Four threads keep each query well under it, and answer as fast on a 5 GB store.
THREADS = 4
ASSET_TYPES = {".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml",
               ".png": "image/png", ".woff2": "font/woff2", ".json": "application/json; charset=utf-8"}
MAX_BODY = 4096  # a POST body is one small JSON object
MAX_IMPORT_BODY, MAX_IMPORT = 65536, 500  # the import carries a marker per error type the browser kept: far fewer than this
MAX_CATEGORY = 100
# Sent with every response. The page is never framed, opened from or embedded by another site, and needs no device feature; it
# sends no referrer, since it asks nothing of Google Fonts that needs one.
SECURITY_HEADERS = (
    ("X-Content-Type-Options", "nosniff"),
    ("Referrer-Policy", "no-referrer"),
    ("Cross-Origin-Opener-Policy", "same-origin"),
    ("Cross-Origin-Resource-Policy", "same-origin"),
    ("X-Frame-Options", "DENY"),
    ("Permissions-Policy", "accelerometer=(), camera=(), display-capture=(), geolocation=(), gyroscope=(), magnetometer=(), "
                           "microphone=(), midi=(), payment=(), usb=()"),
)
INLINE_SCRIPT = re.compile(rb"<script(?![^>]*\ssrc=)[^>]*>(.*?)</script>", re.DOTALL | re.IGNORECASE)


def csp(index):
    """The page's Content-Security-Policy. Scripts come from this origin or are an inline script of index.html, named by hash, worked
    out from the file being served so a rebuild cannot leave the policy behind. Styles allow inline: React sets style attributes.
    Google Fonts is the one outside origin. require-trusted-types-for is left out: React DOM's bundle assigns strings to innerHTML."""
    hashes = " ".join("'sha256-" + base64.b64encode(hashlib.sha256(m.group(1)).digest()).decode() + "'" for m in INLINE_SCRIPT.finditer(index))
    return "; ".join(["default-src 'none'", f"script-src 'self' {hashes}".rstrip(),
                      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com", "font-src https://fonts.gstatic.com",
                      "connect-src 'self'", "img-src 'self' data:", "object-src 'none'", "base-uri 'none'", "form-action 'self'",
                      "frame-ancestors 'none'"])


def etag_of(body):
    return '"' + hashlib.sha256(body).hexdigest()[:32] + '"'


def etag_matches(header, etag):
    """Whether an If-None-Match value names etag (weak comparison, as RFC 9110 asks for it)."""
    return any(t.strip() in ("*", etag, "W/" + etag) for t in (header or "").split(","))


def check_category(category):
    if not isinstance(category, str) or not 0 < len(category) <= MAX_CATEGORY:
        raise ValueError(f"category must be a string of 1 to {MAX_CATEGORY} characters")
    return category


def check_day(day, today):
    """The date of a YYYY-MM-DD string that is not after today. Raises ValueError."""
    # fromisoformat also reads 20261104 and 2026-W45-3, and \d reads any script's digits: ask for the one form the page sends.
    if not isinstance(day, str) or not re.fullmatch(r"[0-9]{4}-[0-9]{2}-[0-9]{2}", day):
        raise ValueError("day must be YYYY-MM-DD or null")
    try:
        day = date.fromisoformat(day)
    except ValueError:
        raise ValueError("day is not a real date") from None
    if day > today:
        raise ValueError("day is after today")
    return day


def parse_span(query):
    """The days= of a /api/sessions or /api/day query string as an int of metrics.SPANS; None when the key is absent. A blank
    or other value raises ValueError (parse_qs would drop a blank one)."""
    got = parse_qs(query, keep_blank_values=True).get("days")
    if got is None:
        return None
    if got[0] not in [str(n) for n in metrics.SPANS]:
        raise ValueError(f"days must be one of {metrics.SPANS}")
    return int(got[0])


def parse_sort(query):
    """The sort= of a /api/sessions query string: "" when the key is absent (the default order), else its first value. A blank
    value, whichever of several, raises ValueError (parse_qs would drop it, and the request would read as unsorted)."""
    got = parse_qs(query, keep_blank_values=True).get("sort")
    if got is None:
        return ""
    if "" in got:
        raise ValueError("empty sort key")
    return got[0]


def parse_fix(body, today):
    """(error type, day) from the JSON body of POST /api/errors/fix; day None removes the marker. Raises ValueError."""
    if not isinstance(body, dict):
        raise ValueError("body must be a JSON object")
    category, day = check_category(body.get("category")), body.get("day", "")
    return category, None if day is None else check_day(day, today)


def parse_mute(body):
    """(error type, muted) from the JSON body of POST /api/errors/mute; muted must be a JSON boolean. Raises ValueError."""
    if not isinstance(body, dict):
        raise ValueError("body must be a JSON object")
    if not isinstance(body.get("muted"), bool):
        raise ValueError("muted must be true or false")
    return check_category(body.get("category")), body["muted"]


def parse_import(body, today):
    """{error type: date} from the JSON body of POST /api/errors/fixes/import. A marker that is not valid is left out, so one bad
    entry in a browser's old copy cannot keep the rest from moving. Raises ValueError for a body that is not an object of fixes."""
    if not isinstance(body, dict) or not isinstance(body.get("fixes"), dict):
        raise ValueError("body must be a JSON object with a fixes object")
    if len(body["fixes"]) > MAX_IMPORT:
        raise ValueError(f"fixes must hold at most {MAX_IMPORT} markers")
    out = {}
    for category, day in body["fixes"].items():
        try:
            out[check_category(category)] = check_day(day, today)
        except ValueError:
            pass
    return out


class App:
    def __init__(self, con, roots, pollers=None):
        self.con, self.roots = con, roots
        self.pollers = limits.pollers() if pollers is None else pollers
        self.lock = threading.Lock()
        # Measure now: one claude -p "/context" run at a time. Not the store lock: the run takes up to measure.TIMEOUT seconds,
        # and only the ingest after it writes.
        self.measuring = threading.Lock()
        self.wake = threading.Event()
        self.stopping = threading.Event()
        # last_change: the time of the last ingest that stored anything, so pages refetch only when data changed.
        self.state = dict(ingesting=False, last_ingest=None, last_change=None, last_stats=None, error=None)
        # How many times last_change was set: last_change has a resolution of a second, and two ingests can store in one.
        self.change_count = 0
        # The nav's Limits pill: limits.alert_of and limits.peak_of over the open windows, worked out after each full cycle
        # (see refresh_alert), and those windows, for /metrics.
        self.limits_alert = None
        self.limits_peak = None
        self.limit_windows = []
        # /metrics: the rendered counters with the key they were built for (see metrics_text), and each session's workload.
        self.counters = None
        self.counters_lock = threading.Lock()
        self.workloads = prom.Workloads()
        self.version = importlib.metadata.version("ai-ledger")
        # The nav's Live badge: (the count, when it was worked out), see live_waiting. Its lock lets one request thread fill it
        # while the others wait for that count.
        self.waiting = (None, None)
        self.waiting_lock = threading.Lock()
        # What the Live reads derived from each stored line, kept between requests so a read parses only the lines new
        # to it: the active list, one session's state, the nav's badge and the /metrics gauges share it.
        self.lines = live.Lines()
        # Live pages: how many are connected, and the sessions each ingest changed, numbered so each page sends a
        # notice for every change since its last one.
        self.watchers = 0
        self.changed = threading.Condition()
        self.generation = 0
        self.changes = collections.deque(maxlen=64)

    def ingest(self, usage=True):
        """Ingest transcripts, and usage data unless usage is False (the fast pass while Live is open)."""
        with self.lock:
            self.state["ingesting"] = True
            try:
                stats = store.ingest(self.con, self.roots, log=None, usage=usage)
                sessions = stats.pop("sessions")
                now = datetime.now(timezone.utc).isoformat(timespec="seconds")
                self.state.update(last_ingest=now, last_stats=stats, error=None)
                if stats["inserted"] or stats.get("usage_files"):
                    self.changed_at(now)
                if sessions:
                    self.publish(sessions)
                if usage and (stats["files"] or stats.get("usage_files") or stats.get("usage_skipped")):
                    print(f"ingest: {stats['files']} files, {stats['inserted']} new lines, {stats.get('usage_files', 0)} usage-data files "
                          f"({stats.get('usage_skipped', 0)} skipped), {stats['seconds']}s", flush=True)
            except Exception as e:  # keep serving; the next run retries
                self.state["error"] = f"{type(e).__name__}: {e}"
                print("ingest failed:", self.state["error"], file=sys.stderr, flush=True)
            finally:
                self.state["ingesting"] = False

    def poll(self):
        """Poll each provider's plan limits that is due. A poller never raises, so ingest goes on whatever the endpoint does."""
        for p in self.pollers:
            if p.due():
                was = dict(p.state)
                p.run(self.con, self.lock)
                if p.state != was:  # a stored reading or a change in poll health changes Limits, so pages refetch
                    self.changed_at(datetime.now(timezone.utc).isoformat(timespec="seconds"))

    def changed_at(self, now):
        self.state["last_change"] = now
        self.change_count += 1

    def refresh_alert(self):
        """Work out the nav's limits alert and its fullest open window, as the Limits page's payload gives them with no
        filters. Run once per full cycle, not per /api/status request: the payload scans the whole request history and every
        open page polls status. A read, as the routes do it: no store lock. It runs in the loop thread, so it delays the next
        fast pass of a Live page by the payload's duration (about 0.14 s on a store of 90,000 requests, once per INTERVAL); if
        a store ever makes it slow, the remedy is a thread of its own. Never raises: whatever the payload does, both are None
        and ingest goes on. Keeps the open windows for /metrics, none after a failure."""
        try:
            payload = limits.payload(self.con.cursor(), polls={p.name: dict(p.state) for p in self.pollers})
            self.limits_alert, self.limits_peak = limits.alert_of(payload["windows"]), limits.peak_of(payload["windows"])
            self.limit_windows = payload["windows"]
        except Exception as e:  # the type only: the message could carry stored text
            self.limits_alert = self.limits_peak = None
            self.limit_windows = []
            print(f"limits alert failed: {type(e).__name__}", file=sys.stderr, flush=True)

    def metrics_text(self):
        """The /metrics body. The counters are worked out again only when the store changed (an ingest or a limit poll
        stored something) or the workloads, prices or automated file did, under a lock of their own, so concurrent scrapes build them once; the
        gauges at every scrape. Reads, as the routes do: no store lock. Raises what a query raises, and the next scrape tries
        again."""
        cur = self.con.cursor()
        with self.counters_lock:
            key = (self.change_count, self.workloads.stat(), prom.file_key(metrics.USER_PRICES), prom.file_key(metrics.USER_AUTOMATED))
            if self.counters is None or self.counters[0] != key:
                sids = [r[0] for r in cur.execute("SELECT session_id FROM sessions").fetchall()]
                self.counters = (key, prom.counters(cur, self.workloads.get(cur, sids)))
            counters = self.counters[1]
        active = live.states(cur, automated=True, lines=self.lines)
        workloads = self.workloads.get(cur, [a["session_id"] for a in active])
        return counters + prom.gauges(active, workloads, self.limit_windows, self.state, self.version)

    def live_waiting(self):
        """How many active sessions wait on the user (live.waiting), for the nav's Live badge. A session's state depends on
        the time, so it is worked out when /api/status asks, and kept for WAITING_TTL seconds: any number of open pages cost
        one read per WAITING_TTL, however many ask at once: the server answers each request on its own thread, so the fill is
        under a lock, and a thread that waited for it takes the count the first one stored. Never raises: a failure gives None,
        which the nav shows as no badge."""
        def fresh(at):
            return at is not None and time.monotonic() - at < WAITING_TTL

        n, at = self.waiting
        if fresh(at):
            return n
        with self.waiting_lock:
            n, at = self.waiting
            if fresh(at):
                return n
            try:
                n = live.waiting(self.con.cursor(), lines=self.lines)
            except Exception as e:  # the type only: the message could carry stored text
                n = None
                print(f"live waiting failed: {type(e).__name__}", file=sys.stderr, flush=True)
            self.waiting = (n, time.monotonic())
            return n

    def loop(self):
        """Ingest everything and poll limits every INTERVAL, then refresh the limits alert; in between, ingest transcripts
        every LIVE_INTERVAL while a Live page is connected."""
        due = 0
        while not self.stopping.is_set():
            if time.monotonic() >= due:
                self.ingest()
                self.poll()
                self.refresh_alert()
                due = time.monotonic() + INTERVAL
            elif self.watchers:
                self.ingest(usage=False)
            self.wake.wait(LIVE_INTERVAL if self.watchers else max(0, due - time.monotonic()))
            self.wake.clear()

    def stop(self, thread):
        """End the ingest loop so nothing holds the connection at exit (DuckDB's bindings warn about leaks otherwise)."""
        self.stopping.set()
        self.wake.set()
        with self.changed:
            self.changed.notify_all()  # Live streams return
        thread.join()

    def publish(self, sessions):
        with self.changed:
            self.generation += 1
            self.changes.append((self.generation, frozenset(sessions)))
            self.changed.notify_all()

    def changes_since(self, generation, timeout):
        """(newest generation, sessions changed after generation), waiting up to timeout for a change. None for the
        sessions when the change log no longer reaches back that far: the page then refetches everything."""
        with self.changed:
            if self.generation == generation and not self.stopping.is_set():
                self.changed.wait(timeout)
            newer = [s for g, s in self.changes if g > generation]
            if self.generation - generation > len(newer):
                return self.generation, None
            return self.generation, frozenset().union(*newer)

    def watch(self, delta):
        """Count a Live page in (+1) or out (-1); the first one starts the fast pass at once."""
        with self.changed:
            self.watchers += delta
            first = delta > 0 and self.watchers == 1
        if first:
            self.wake.set()

    def measure(self, body):
        """Run Measure now for the project the body names, then ingest so its snapshot lands. Returns the answer; raises
        ValueError for a bad body and measure.MeasureError for a run that cannot go or failed."""
        project = measure.parse(body)
        if not self.measuring.acquire(blocking=False):
            raise measure.MeasureError(409, "a measurement is already running")
        try:
            cur = self.con.cursor()  # reads, as the routes do: no store lock
            if not measure.known(cur, project):
                raise measure.MeasureError(404, "project not found")
            folder = measure.folder(cur, project)
            if folder is None:
                raise measure.MeasureError(404, "no folder of the project exists any more")
            model = measure.model(cur, project)
            session_id = measure.run(folder, model)
            self.ingest()
        finally:
            self.measuring.release()
        return dict(session_id=session_id, project=project, cwd=folder, model=model)

    def status(self):
        cur = self.con.cursor()
        counts = {t: cur.execute(f"SELECT count(*) FROM {t}").fetchone()[0] for t in ("raw_lines", "files", "sessions", "requests", "tool_calls")}
        return dict(self.state, counts=counts, interval=INTERVAL, limits={p.name: dict(p.state) for p in self.pollers},
                    limits_alert=self.limits_alert, limits_peak=self.limits_peak, live_waiting=self.live_waiting(),
                    project_order=metrics.project_order(cur), automated_file=metrics.automated_file())


def asset(path):
    """The build file at /assets/<name>, or None when the name leaves the build's assets folder or has no known type."""
    base = os.path.realpath(os.path.join(WEB, "assets"))
    full = os.path.realpath(os.path.join(base, path[len("/assets/"):]))
    ext = os.path.splitext(full)[1]
    return (full, ASSET_TYPES[ext]) if os.path.dirname(full) == base and ext in ASSET_TYPES and os.path.isfile(full) else None


def handler(app, port=PORT, metrics_hosts=(), proxy_hosts=()):
    """The request handler. Lowercase Host values accepted besides 127.0.0.1:<port>: metrics_hosts by GET /metrics, proxy_hosts by
    every route."""
    metrics_hosts, proxy_hosts = frozenset(metrics_hosts), frozenset(proxy_hosts)

    class Handler(BaseHTTPRequestHandler):
        def handle(self):
            """Serve the connection. A browser that drops a request (a page cancels a fetch it no longer needs) leaves nothing to
            answer: swallow the write that fails, instead of the server printing its traceback."""
            try:
                super().handle()
            except ConnectionError:
                pass

        def send(self, code, body, ctype="application/json; charset=utf-8", headers=(), cache="no-store"):
            data = body if isinstance(body, bytes) else body.encode()
            self.send_response(code)
            self.send_header("Content-Type", ctype)
            self.send_header("Content-Length", str(len(data)))
            self.send_header("Cache-Control", cache)
            for k, v in (*SECURITY_HEADERS, *headers):
                self.send_header(k, v)
            self.end_headers()
            if code != 304:
                self.wfile.write(data)

        def send_page(self, index):
            """index.html with its policy. no-cache with an ETag: the browser revalidates, so a rebuild shows at once, and an
            unchanged page costs a 304."""
            etag = etag_of(index)
            headers = [("Content-Security-Policy", csp(index)), ("ETag", etag)]
            if etag_matches(self.headers.get("If-None-Match"), etag):
                return self.send(304, b"", "text/html; charset=utf-8", headers, cache="no-cache")
            self.send(200, index, "text/html; charset=utf-8", headers, cache="no-cache")

        def json(self, obj):
            self.send(200, json.dumps(obj, separators=(",", ":"), default=str))

        def live_events(self):
            """Server-Sent Events for a Live page: a changed notice naming the sessions that gained lines (never their
            content), or a keep-alive comment every KEEPALIVE seconds. Runs until the page goes or the app stops."""
            self.send_response(200)
            for k, v in (("Content-Type", "text/event-stream"), ("Cache-Control", "no-store"), ("X-Accel-Buffering", "no"), *SECURITY_HEADERS):
                self.send_header(k, v)
            self.end_headers()
            app.watch(1)
            try:
                generation = app.generation
                self.wfile.write(b"retry: 2000\n\n")
                self.wfile.flush()
                while not app.stopping.is_set():
                    generation, sessions = app.changes_since(generation, KEEPALIVE)
                    if sessions is None:
                        msg = 'event: changed\ndata: {"sessions":null}\n\n'
                    elif sessions:
                        msg = f"event: changed\ndata: {json.dumps(dict(sessions=sorted(sessions)))}\n\n"
                    else:
                        msg = ": keep-alive\n\n"
                    self.wfile.write(msg.encode())
                    self.wfile.flush()
            finally:  # the page went: handle swallows the failed write
                app.watch(-1)

        def json_body(self, limit=MAX_BODY):
            """The request's JSON body. Only application/json: a form post from another site cannot send it without a CORS
            preflight, which this server never answers."""
            if self.headers.get("Content-Type", "").split(";")[0].strip().lower() != "application/json":
                raise ValueError("content type must be application/json")
            try:
                n = int(self.headers.get("Content-Length", ""))
            except ValueError:
                raise ValueError("Content-Length is missing") from None
            if not 0 <= n <= limit:
                raise ValueError(f"body must be at most {limit} bytes")
            try:
                return json.loads(self.rfile.read(n))
            except (ValueError, RecursionError):
                raise ValueError("body must be JSON") from None

        def host(self):
            return (self.headers.get("Host") or "").lower()

        def checked_host(self, metrics=False):
            """Serve only 127.0.0.1; send localhost there (the browser keeps the page's settings per origin); refuse other hosts,
            which stops DNS rebinding. A --proxy-host name, the one a proxy such as tailscale serve passes on, gets every route; a
            --metrics-host name gets a GET of /metrics (metrics) only."""
            host = self.host()
            if host in proxy_hosts or (metrics and host in metrics_hosts):
                return True
            if host == f"localhost:{port}":
                self.send(301, "", headers=[("Location", f"http://{HOST}:{port}{self.path}")])
                return False
            if host != f"{HOST}:{port}":
                self.send(403, "forbidden host\n", "text/plain")
                return False
            return True

        def same_site_only(self, method, path):
            """Refuse a request another site made, before it runs. /api and every POST are for this page's own scripts: a
            cross-site page can still send them (a form post, a no-cors fetch, an EventSource), and /api/refresh needs no body.
            Sec-Fetch-Site says who sent it; a browser without it sends Origin on a POST. Requests with neither (curl, the
            command line) and page navigations pass. Behind a --proxy-host proxy the page's origin is that host, over https or
            http as the proxy serves it."""
            if method == "GET" and not path.startswith("/api"):
                return True
            site, origin = self.headers.get("Sec-Fetch-Site"), self.headers.get("Origin")
            if site is not None:
                ok = site.lower() in ("same-origin", "none")
            else:
                host = self.host()
                mine = (f"https://{host}", f"http://{host}") if host in proxy_hosts else (f"http://{HOST}:{port}",)
                ok = origin is None or origin.lower() in mine
            if not ok:
                self.send(403, "forbidden cross-site request\n", "text/plain")
            return ok

        def do_GET(self):
            if not self.checked_host(metrics=urlsplit(self.path).path == "/metrics"):
                return
            if not self.same_site_only("GET", urlsplit(self.path).path):
                return
            url = urlsplit(self.path)
            q = {k: v[0] for k, v in parse_qs(url.query).items()}
            try:
                if url.path == "/":
                    self.send(302, "", headers=[("Location", "/usage")])
                elif url.path in PAGES:
                    try:
                        with open(os.path.join(WEB, "index.html"), "rb") as fh:
                            self.send_page(fh.read())
                    except FileNotFoundError:
                        self.send(503, "frontend build missing: run npm install && npm run build in web/\n", "text/plain")
                elif url.path.startswith("/assets/"):
                    found = asset(url.path)
                    if found is None:
                        self.send(404, "not found\n", "text/plain")
                    else:  # names carry a content hash, so a file never changes
                        with open(found[0], "rb") as fh:
                            self.send(200, fh.read(), found[1], cache="public, max-age=31536000, immutable")
                elif url.path == "/metrics":
                    try:
                        body = app.metrics_text()
                    except Exception as e:  # the type only: the message could carry stored text
                        print(f"metrics failed: {type(e).__name__}", file=sys.stderr, flush=True)
                        return self.send(500, f"{type(e).__name__}\n", "text/plain; charset=utf-8")
                    self.send(200, body, prom.CONTENT_TYPE)
                elif url.path == "/api/live/events":
                    self.live_events()
                elif url.path == "/api/live":
                    self.json(dict(live.sessions(app.con.cursor(), q.get("project", ""), q.get("source", ""), automated=q.get("automated") == "1",
                                                 text=q.get("text") == "1", lines=app.lines, with_agents=q.get("agents") == "1"),
                                   automated_file=metrics.automated_file()))
                elif url.path == "/api/agents":  # agent-top's poll: the sessions of its running processes, whatever their age
                    sids = q.get("sessions")  # absent or blank: none; an empty item between commas is malformed
                    self.json(live.by_id(app.con.cursor(), sids.split(",") if sids else [], lines=app.lines))
                elif url.path == "/api/live/session":
                    detail = live.session(app.con.cursor(), q.get("id", ""), q.get("after", ""), text=q.get("text") == "1", lines=app.lines)
                    self.send(404, json.dumps(dict(error="session not found"))) if detail is None else self.json(detail)
                elif url.path == "/api/status":
                    self.json(app.status())
                elif url.path == "/api/briefing":
                    self.json(metrics.briefing(app.con.cursor(), datetime.now(timezone.utc).replace(tzinfo=None)))
                elif url.path == "/api/errors":
                    self.json(metrics.errors_payload(app.con.cursor(), app.state["last_ingest"]))
                elif url.path == "/api/errors/marks":  # the marks alone: the page's resync after a write it cannot account for
                    self.json(metrics.error_marks(app.con.cursor()))
                elif url.path == "/api/error":
                    detail = metrics.error_detail(app.con.cursor(), q.get("id", ""))
                    self.send(404, json.dumps(dict(error="error not found"))) if detail is None else self.json(detail)
                elif url.path == "/api/session":
                    detail = metrics.session(app.con.cursor(), q.get("id", ""))
                    self.send(404, json.dumps(dict(error="session not found"))) if detail is None else self.json(detail)
                elif url.path == "/api/prompt":  # the session's whole first prompt; /api/session caps it
                    text = titles.first_prompt(app.con.cursor(), q.get("session", ""), cap=None)
                    self.send(404, json.dumps(dict(error="prompt not found"))) if text is None else self.json(dict(text=text))
                elif url.path == "/api/sessions":
                    self.json(metrics.session_list(app.con.cursor(), q.get("project", ""), int(q.get("range") or 0), q.get("q", ""),
                                                   q.get("near") == "1", int(q.get("offset") or 0), max(1, int(q.get("limit") or 100)),
                                                   day=q.get("day", ""), automated=q.get("automated") == "1", source=q.get("source", ""),
                                                   sort=parse_sort(url.query), desc=q.get("desc") == "1", days=parse_span(url.query)))
                elif url.path == "/api/day":
                    self.json(metrics.day_view(app.con.cursor(), q.get("project", ""), int(q.get("range") or 0), q.get("day", ""),
                                               automated=q.get("automated") == "1", source=q.get("source", ""), days=parse_span(url.query) or 1))
                elif url.path == "/api/calendar":  # no range: the calendar's 53 weeks are its own
                    self.json(metrics.calendar(app.con.cursor(), q.get("project", ""), automated=q.get("automated") == "1",
                                               source=q.get("source", "")))
                elif url.path == "/api/palette":
                    self.json(metrics.palette(app.con.cursor(), q.get("project", ""), int(q.get("range") or 0),
                                              automated=q.get("automated") == "1", source=q.get("source", "")))
                elif url.path == "/api/limits":
                    self.json(limits.payload(app.con.cursor(), int(q.get("range") or 0), q.get("source", ""), q.get("project", ""),
                                             polls={p.name: dict(p.state) for p in app.pollers}))
                elif url.path == "/api/limits/window":  # one closed window's curve, for the history strip
                    got = limits.window_curve(app.con.cursor(), q.get("provider", ""), q.get("limit_id", ""), q.get("scope", ""), q.get("start", ""),
                                             q.get("resets_at", ""))
                    self.send(404, json.dumps(dict(error="window not found"))) if got is None else self.json(got)
                elif url.path == "/api/insights":
                    self.json(insights.payload(app.con.cursor(), q.get("project", ""), int(q.get("range") or 0), q.get("source", ""),
                                               automated=q.get("automated") == "1", usage_dir=app.roots.get("insights")))
                elif url.path == "/api/models":
                    self.json(models.payload(app.con.cursor(), q, app.workloads))
                elif url.path == "/api/context":
                    self.json(context.payload(app.con.cursor(), q.get("project", ""), int(q.get("range") or 0), q.get("source", ""),
                                              automated=q.get("automated") == "1"))
                elif url.path == "/api/tool":
                    self.json(metrics.tool_detail(app.con.cursor(), q.get("kind", ""), q.get("name", ""), q.get("project", ""),
                                                  int(q.get("range") or 0), automated=q.get("automated") == "1", source=q.get("source", "")))
                elif url.path == "/api/usage":
                    self.json(metrics.usage(app.con.cursor(), q.get("project", ""), int(q.get("range") or 0), q.get("session", ""),
                                            automated=q.get("automated") == "1", source=q.get("source", "")))
                else:
                    self.send(404, "not found\n", "text/plain")
            except ValueError as e:
                self.send(400, json.dumps(dict(error=str(e))))
            except duckdb.Error as e:  # answer, instead of dropping the connection. The type only: the message could carry stored text
                print(f"{url.path} failed: {type(e).__name__}", file=sys.stderr, flush=True)
                self.send(500, json.dumps(dict(error="internal error")))

        def do_POST(self):
            if not self.checked_host():
                return
            path = urlsplit(self.path).path
            if not self.same_site_only("POST", path):
                return
            if path == "/api/refresh":
                app.ingest()
                self.json(app.status())
            elif path == "/api/context/measure":
                try:
                    self.json(app.measure(self.json_body()))
                except ValueError as e:
                    self.send(400, json.dumps(dict(error=str(e))))
                except measure.MeasureError as e:  # the stderr tail goes to the page that asked, never to the log
                    self.send(e.status, json.dumps(dict(error=e.message, **(dict(stderr=e.stderr) if e.stderr else {}))))
                except Exception as e:  # a store error: answer, instead of dropping the connection
                    print(f"measure request failed: {type(e).__name__}", file=sys.stderr, flush=True)
                    self.send(500, json.dumps(dict(error="internal error")))
            elif path in ("/api/errors/fix", "/api/errors/mute", "/api/errors/fixes/import"):
                kind = path.rsplit("/", 1)[1]  # fix, mute or import
                try:
                    try:
                        today = metrics.local_today(app.con.cursor())
                        got = (parse_fix(self.json_body(), today) if kind == "fix" else parse_mute(self.json_body()) if kind == "mute"
                               else parse_import(self.json_body(MAX_IMPORT_BODY), today))
                    except ValueError as e:
                        return self.send(400, json.dumps(dict(error=str(e))))
                    # The ingest thread writes through app.con under app.lock, as the limit pollers do: take it for the write, so a
                    # mark never lands in the middle of an ingest's transaction and two writes cannot conflict. The import decides
                    # what the store already has here, at write time, not from what the page saw when it loaded.
                    with app.lock:
                        cur = app.con.cursor()
                        if kind == "fix":
                            store.set_error_fix(cur, *got)
                        elif kind == "mute":
                            store.set_error_muted(cur, *got)
                        else:
                            store.import_error_fixes(cur, got)
                        marks = metrics.error_marks(cur)
                except Exception as e:  # a store error: answer, instead of dropping the connection. The request body is never logged; the error's own text may name a type id
                    print(f"marks request failed: {type(e).__name__}: {e}", file=sys.stderr, flush=True)
                    return self.send(500, json.dumps(dict(error="internal error")))
                self.json(marks)
            else:
                self.send(404, "not found\n", "text/plain")

        def log_message(self, fmt, *args):
            pass

    return Handler


def can_open():
    """A browser the user can see: a terminal runs the app, and on Linux a display exists (webbrowser falls back to a
    text browser that takes the terminal otherwise)."""
    return sys.stdout.isatty() and (sys.platform != "linux" or bool(os.environ.get("DISPLAY") or os.environ.get("WAYLAND_DISPLAY")))


def serve(con, roots, port=PORT, open_page=False, metrics_hosts=(), proxy_hosts=()):
    con.execute(f"SET memory_limit = '{MEMORY_LIMIT}'")
    con.execute(f"SET threads = {THREADS}")
    app = App(con, roots)
    try:
        httpd = ThreadingHTTPServer((HOST, port), handler(app, port, metrics_hosts, proxy_hosts))
    except OSError as e:
        sys.exit(f"cannot listen on {HOST}:{port}: {e}; pass --port to use another port")
    loop = threading.Thread(target=app.loop, daemon=True)
    loop.start()
    print(f"serving http://{HOST}:{port}/ (ingest every {INTERVAL}s)", flush=True)
    if open_page and can_open():
        try:
            webbrowser.open(f"http://{HOST}:{port}/")
        except Exception:  # the printed URL still works
            pass
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        httpd.server_close()
        app.stop(loop)


def host_header(value):
    """A --metrics-host or --proxy-host value as a Host header carries it: a name, with a port or not, lowercase."""
    if not re.fullmatch(r"[A-Za-z0-9.-]+(:[0-9]{1,5})?", value):
        raise argparse.ArgumentTypeError(f"not a host or host:port: {value!r}")
    return value.lower()


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("command", nargs="?", choices=["serve", "ingest", "rebuild"], default="serve")
    ap.add_argument("--projects", default=store.DEFAULT_ROOT, help="Claude Code transcript root")
    ap.add_argument("--codex", default=store.DEFAULT_CODEX, help="Codex home")
    ap.add_argument("--grok", default=store.DEFAULT_GROK, help="Grok home")
    ap.add_argument("--usage-data", default=store.DEFAULT_USAGE_DATA, help="Claude Code /insights usage-data directory")
    ap.add_argument("--db", help=f"database file (default {store.DEFAULT_DB})")
    ap.add_argument("--port", type=int, default=PORT, help=f"port to serve on at {HOST} (default {PORT})")
    ap.add_argument("--no-open", action="store_true", help="serve without opening the browser")
    ap.add_argument("--metrics-host", action="append", default=[], type=host_header, metavar="HOST[:PORT]",
                    help="also answer GET /metrics for this Host header, as a proxy such as tailscale serve sends it; repeatable")
    ap.add_argument("--proxy-host", action="append", default=[], type=host_header, metavar="HOST[:PORT]",
                    help="also answer every route for this Host header, as a proxy such as tailscale serve sends it; the pages "
                         "show full transcripts and the proxy adds no login, so use a private network only; repeatable")
    ap.add_argument("--version", action="version", version=f"ai-ledger {importlib.metadata.version('ai-ledger')}")
    a = ap.parse_args(argv)
    roots = dict(claude=a.projects, codex=a.codex, grok=a.grok, insights=a.usage_data)
    folder = os.path.dirname(os.path.abspath(a.db or store.DEFAULT_DB))  # the user files sit next to the store
    metrics.USER_PRICES, metrics.USER_AUTOMATED = os.path.join(folder, "prices.json"), os.path.join(folder, "automated.json")
    prom.USER_WORKLOADS = os.path.join(folder, "workloads.json")
    try:
        con = store.open_store(a.db)
    except (store.StoreBusy, store.StoreNotMoved) as e:
        print(e, file=sys.stderr)
        sys.exit(1)
    if a.command == "serve":
        serve(con, roots, a.port, open_page=not a.no_open, metrics_hosts=a.metrics_host, proxy_hosts=a.proxy_host)
    elif a.command == "ingest":
        t = time.time()
        print(store.ingest(con, roots, log=print))
        print(f"done in {time.time() - t:.1f}s")
    else:
        print(store.rebuild(con))
    con.close()

