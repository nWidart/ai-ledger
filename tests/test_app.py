import argparse
import base64
import contextlib
import hashlib
import http.client
import importlib.metadata
import io
import json
import os
import re
import socket
import subprocess
import sys
import tempfile
import threading
import time
import unittest
from datetime import datetime, timedelta
from unittest import mock
from http.server import ThreadingHTTPServer

import duckdb

from ai_ledger import app, limits, live, metrics, prom, store

USAGE_DATA = os.path.join(os.path.dirname(os.path.abspath(__file__)), "fixtures", "usage-data")


class AppTest(unittest.TestCase):
    """The pages and assets come from the frontend build in src/ai_ledger/web (npm run build in web/); the host check guards all of them."""

    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.mkdtemp()
        cls.con = store.open_store(os.path.join(cls.tmp, "d", "x.duckdb"))
        store.insert(cls.con.cursor(), "sessions", ["session_id", "project", "first_ts", "last_ts"],
                     [("s1", "foo", "2026-11-04 10:00:00", "2026-11-04 11:00:00")])
        store.insert(cls.con.cursor(), "prompts", ["prompt_id", "session_id", "ts"], [("p1", "s1", "2026-11-04 10:00:00")])
        store.insert(cls.con.cursor(), "tool_calls", ["tool_use_id", "session_id", "tool", "input_summary", "start_ts", "end_ts", "is_error"],
                     [("t1", "s1", "Bash", "npm test", "2026-11-04 10:01:00", "2026-11-04 10:01:02", False)])
        store.ingest(cls.con, dict(insights=USAGE_DATA))
        cls.app = app.App(cls.con, dict(claude=cls.tmp, insights=USAGE_DATA))
        cls.httpd = ThreadingHTTPServer(("127.0.0.1", 0), app.handler(cls.app))
        threading.Thread(target=cls.httpd.serve_forever, daemon=True).start()

    @classmethod
    def tearDownClass(cls):
        cls.httpd.shutdown()
        cls.httpd.server_close()
        cls.con.close()

    def get(self, path, host=f"{app.HOST}:{app.PORT}", server=None):
        h = http.client.HTTPConnection("127.0.0.1", (server or self.httpd).server_address[1])
        h.request("GET", path, headers={"Host": host})
        r = h.getresponse()
        return r.status, dict(r.getheaders()), r.read()

    def test_pages_serve_the_build(self):
        with open(os.path.join(app.WEB, "index.html"), "rb") as fh:
            index = fh.read()
        for path in app.PAGES:
            status, headers, body = self.get(path)
            self.assertEqual((status, headers["Content-Type"], headers["Cache-Control"], body), (200, "text/html; charset=utf-8", "no-cache", index))

    def request(self, method, path, headers=None, body=None, host=f"{app.HOST}:{app.PORT}", server=None):
        h = http.client.HTTPConnection("127.0.0.1", (server or self.httpd).server_address[1])
        h.request(method, path, body=body, headers={"Host": host, **(headers or {})})
        r = h.getresponse()
        return r.status, dict(r.getheaders()), r.read()

    def test_every_response_carries_the_security_headers(self):
        for path in ("/usage", "/assets/" + next(n for n in os.listdir(os.path.join(app.WEB, "assets")) if n.endswith(".js")),
                     "/api/status", "/api/nothing", "/"):
            _, headers, _ = self.get(path)
            for name, value in app.SECURITY_HEADERS:
                self.assertEqual(headers.get(name), value, f"{name} on {path}")
        headers = dict(app.SECURITY_HEADERS)
        self.assertEqual((headers["X-Content-Type-Options"], headers["X-Frame-Options"], headers["Cross-Origin-Opener-Policy"],
                          headers["Cross-Origin-Resource-Policy"], headers["Referrer-Policy"]),
                         ("nosniff", "DENY", "same-origin", "same-origin", "no-referrer"))
        for feature in ("camera=()", "microphone=()", "geolocation=()"):
            self.assertIn(feature, headers["Permissions-Policy"])
        self.assertEqual(self.request("POST", "/api/nothing")[1]["X-Content-Type-Options"], "nosniff")
        self.assertEqual(self.get("/api/status", host=f"localhost:{app.PORT}")[1]["X-Content-Type-Options"], "nosniff")

    def test_a_dropped_request_logs_nothing(self):
        # A page that cancels a fetch closes the socket before the answer: the write fails, and the server stays quiet.
        err = io.StringIO()
        with mock.patch.object(self.httpd.RequestHandlerClass, "json", side_effect=BrokenPipeError), contextlib.redirect_stderr(err):
            with self.assertRaises(http.client.RemoteDisconnected):
                self.get("/api/status")
        self.assertEqual(err.getvalue(), "")
        self.assertEqual(self.get("/api/status")[0], 200)

    def test_policy_names_the_inline_script_the_page_serves(self):
        self.assertNotIn("Content-Security-Policy", self.get("/api/status")[1])  # only HTML carries a policy
        _, headers, body = self.get("/usage")
        scripts = re.findall(rb"<script(?![^>]*\ssrc=)[^>]*>(.*?)</script>", body, re.DOTALL)
        self.assertEqual(len(scripts), 1)  # the theme script: anything else inline needs a decision
        digest = "'sha256-" + base64.b64encode(hashlib.sha256(scripts[0]).digest()).decode() + "'"
        policy = {d.split()[0]: d.split()[1:] for d in headers["Content-Security-Policy"].split("; ")}
        self.assertIn(digest, policy["script-src"])
        self.assertEqual(policy["script-src"], ["'self'", digest])
        self.assertEqual((policy["default-src"], policy["frame-ancestors"], policy["base-uri"], policy["object-src"]),
                         (["'none'"], ["'none'"], ["'none'"], ["'none'"]))
        self.assertNotIn("'unsafe-inline'", policy["script-src"])
        self.assertEqual(policy["connect-src"], ["'self'"])

    def test_policy_follows_a_rebuilt_page(self):
        a = b'<!doctype html><script>var a = 1;</script><script type="module" src="/assets/x.js"></script>'
        b = b'<!doctype html><script>var a = 2;</script>'
        self.assertNotEqual(app.csp(a), app.csp(b))
        self.assertEqual(app.csp(a).count("sha256-"), 1)
        self.assertIn("script-src 'self';", app.csp(b"<!doctype html><p>no script</p>"))

    def test_page_revalidates_with_an_etag(self):
        status, headers, body = self.get("/usage")
        etag = headers["ETag"]
        self.assertEqual((status, headers["Cache-Control"]), (200, "no-cache"))
        self.assertRegex(etag, r'^"[0-9a-f]{32}"$')
        self.assertEqual(self.get("/live")[1]["ETag"], etag)
        for sent in (etag, f"W/{etag}", f'"other", {etag}', "*"):
            status, headers, body = self.request("GET", "/usage", {"If-None-Match": sent})
            self.assertEqual((status, body, headers["ETag"], headers["Cache-Control"]), (304, b"", etag, "no-cache"), sent)
            self.assertIn("Content-Security-Policy", headers)
            self.assertEqual(headers["X-Content-Type-Options"], "nosniff")
        status, _, body = self.request("GET", "/usage", {"If-None-Match": '"stale"'})
        self.assertEqual((status, bool(body)), (200, True))
        # The API is never cached and carries no ETag.
        self.assertEqual(self.get("/api/status")[1]["Cache-Control"], "no-store")
        self.assertNotIn("ETag", self.get("/api/status")[1])

    def test_page_ignores_its_query_string(self):
        # The web app keeps its view in the query string, so the server must serve the page whatever the query.
        plain, with_query = self.get("/usage"), self.get("/usage?project=foo&range=7")
        self.assertEqual((with_query[0], with_query[2]), (plain[0], plain[2]))
        for name in ("Content-Type", "Content-Security-Policy", "Cache-Control", "ETag"):
            self.assertEqual(with_query[1][name], plain[1][name], name)

    def test_cross_site_requests_to_the_api_are_refused(self):
        for site in ("cross-site", "same-site", "CROSS-SITE"):
            for method, path in (("GET", "/api/status"), ("POST", "/api/refresh"), ("GET", "/api/live/events"),
                                 ("POST", "/api/errors/mute")):
                status, headers, _ = self.request(method, path, {"Sec-Fetch-Site": site, "Content-Type": "application/json"}, b"{}")
                self.assertEqual(status, 403, f"{method} {path} {site}")
                self.assertEqual(headers["X-Content-Type-Options"], "nosniff")

    def test_refused_refresh_does_not_ingest(self):
        with mock.patch.object(self.app, "ingest") as ingest:
            self.assertEqual(self.request("POST", "/api/refresh", {"Sec-Fetch-Site": "cross-site"})[0], 403)
            self.assertEqual(self.request("POST", "/api/refresh", {"Origin": "https://evil.example"})[0], 403)
            ingest.assert_not_called()

    def test_origin_decides_when_fetch_metadata_is_missing(self):
        mine = f"http://{app.HOST}:{app.PORT}"
        for origin in ("https://evil.example", "null", f"http://localhost:{app.PORT}", "http://127.0.0.1:1", f"https://{app.HOST}:{app.PORT}"):
            self.assertEqual(self.request("GET", "/api/status", {"Origin": origin})[0], 403, origin)
            self.assertEqual(self.request("POST", "/api/refresh", {"Origin": origin})[0], 403, origin)
        self.assertEqual(self.request("GET", "/api/status", {"Origin": mine})[0], 200)

    def test_same_origin_and_headerless_requests_pass(self):
        for headers in ({}, {"Sec-Fetch-Site": "same-origin"}, {"Sec-Fetch-Site": "none"},
                        {"Sec-Fetch-Site": "same-origin", "Origin": f"http://{app.HOST}:{app.PORT}"}):
            self.assertEqual(self.request("GET", "/api/status", headers)[0], 200, headers)
        with mock.patch.object(self.app, "ingest") as ingest:
            self.assertEqual(self.request("POST", "/api/refresh")[0], 200)
            self.assertEqual(self.request("POST", "/api/refresh", {"Sec-Fetch-Site": "same-origin"})[0], 200)
            self.assertEqual(ingest.call_count, 2)

    def test_pages_and_assets_open_from_other_sites(self):
        js = next(n for n in os.listdir(os.path.join(app.WEB, "assets")) if n.endswith(".js"))
        for path in ("/usage", "/live", f"/assets/{js}"):
            self.assertEqual(self.request("GET", path, {"Sec-Fetch-Site": "cross-site", "Sec-Fetch-Mode": "navigate"})[0], 200, path)

    def test_root_opens_activity(self):
        status, headers, _ = self.get("/")
        self.assertEqual((status, headers["Location"]), (302, "/usage"))

    def test_assets(self):
        names = os.listdir(os.path.join(app.WEB, "assets"))
        js = next(n for n in names if n.endswith(".js"))
        status, headers, body = self.get(f"/assets/{js}")
        self.assertEqual((status, headers["Content-Type"]), (200, "text/javascript; charset=utf-8"))
        self.assertIn("immutable", headers["Cache-Control"])
        self.assertTrue(body)
        css = next(n for n in names if n.endswith(".css"))
        self.assertEqual(self.get(f"/assets/{css}")[1]["Content-Type"], "text/css; charset=utf-8")

    def test_assets_stay_inside_the_build(self):
        for path in ("/assets/../app.py", "/assets/../index.html", "/assets/%2e%2e/index.html", "/assets/", "/assets/missing.js",
                     "/assets//etc/passwd", "/theme.css", "/nav.html"):
            self.assertEqual(self.get(path)[0], 404, path)

    def test_tool_inspector(self):
        status, _, body = self.get("/api/tool?kind=tool&name=Bash")
        self.assertEqual((status, json.loads(body)["totals"]["calls"]), (200, 1))
        status, _, body = self.get("/api/tool?kind=tool&name=Glob&range=30")
        self.assertEqual((status, json.loads(body)["totals"]["calls"]), (200, 0))
        status, _, body = self.get("/api/tool?kind=hook&name=Bash")
        self.assertEqual((status, json.loads(body)), (400, dict(error="unknown kind: hook")))
        status, _, body = self.get("/api/tool?kind=tool&name=Bash&source=gemini")
        self.assertEqual((status, json.loads(body)), (400, dict(error="unknown source: gemini")))
        self.assertEqual(self.get("/api/tool?kind=tool&name=Bash&source=grok")[0], 200)

    def test_palette(self):
        status, _, body = self.get("/api/palette?range=0")
        got = json.loads(body)
        self.assertEqual(status, 200)
        for k in ("projects", "sources", "tools", "mcp", "skills", "categories"):
            self.assertIsInstance(got[k], list, k)
        self.assertEqual([(r["name"], r["calls"]) for r in got["tools"]], [("Bash", 1)])
        status, _, body = self.get("/api/palette?source=gemini")
        self.assertEqual((status, json.loads(body)), (400, dict(error="unknown source: gemini")))
        status, _, body = self.get("/api/palette?range=-1")
        self.assertEqual((status, json.loads(body)), (400, dict(error="range must be >= 0")))

    def test_briefing_needs_no_visit_parameter(self):
        status, headers, body = self.get("/api/briefing")
        self.assertEqual((status, headers["Cache-Control"]), (200, "no-store"))
        snapshot = json.loads(body)
        self.assertEqual(set(snapshot), {"at", "cost_24h", "repeated"})
        self.assertEqual(snapshot["repeated"], [])

    def test_status_carries_project_order(self):
        status, _, body = self.get("/api/status")
        got = json.loads(body)
        self.assertEqual(status, 200)
        self.assertEqual(got["project_order"], metrics.project_order(self.con.cursor()))
        self.assertIn("last_change", got)

    def test_status_carries_the_automated_file(self):
        # Every page reads the file's state from the status poll: the toggle's hint and the app's warning.
        with tempfile.TemporaryDirectory() as d:
            path = os.path.join(d, "automated.json")
            with mock.patch.object(metrics, "USER_AUTOMATED", path):
                self.assertEqual(json.loads(self.get("/api/status")[2])["automated_file"], dict(path=path, error=None, projects=[]))
                with open(path, "w") as f:
                    f.write("{not json")
                got = json.loads(self.get("/api/status")[2])["automated_file"]
        self.assertEqual((got["path"], got["projects"]), (path, []))
        self.assertTrue(got["error"])

    def test_insights(self):
        self.assertIn("/insights", app.PAGES)
        status, _, body = self.get("/api/insights?range=0")
        got = json.loads(body)
        self.assertEqual((status, got["coverage"]["facets"], got["coverage"]["dir"]), (200, 3, USAGE_DATA))
        self.assertEqual(len(got["sessions"]), 3)
        status, _, body = self.get("/api/insights?source=gemini")
        self.assertEqual((status, json.loads(body)), (400, dict(error="unknown source: gemini")))

    def test_context(self):
        status, _, body = self.get("/api/context?range=7")
        got = json.loads(body)
        self.assertEqual(status, 200)
        self.assertEqual(sorted(got), sorted(["project", "range", "automated", "source", "start", "end", "projects", "project_order", "automated_file",
                                              "coverage", "starting", "growth", "grids", "sessions_map", "fills", "cost", "tips", "overhead"]))
        self.assertEqual((got["range"], got["tips"], got["starting"]["sessions"]), (7, [], 0))
        self.assertEqual(self.get("/api/context?project=foo&source=codex&automated=1")[0], 200)
        status, _, body = self.get("/api/context?source=gemini")
        self.assertEqual((status, json.loads(body)), (400, dict(error="unknown source: gemini")))
        status, _, body = self.get("/api/context?range=-1")
        self.assertEqual((status, json.loads(body)), (400, dict(error="range must be >= 0")))

    def test_live(self):
        self.assertIn("/live", app.PAGES)
        status, _, body = self.get("/api/live")
        self.assertEqual((status, json.loads(body)["sessions"]), (200, []))
        self.assertEqual(json.loads(body)["automated_file"], metrics.automated_file())
        self.assertEqual(self.get("/api/live?source=gemini")[0], 400)
        with mock.patch.object(app.live, "sessions", wraps=app.live.sessions) as listed:
            self.assertEqual(self.get("/api/live?text=1")[0], 200)
            self.assertEqual(self.get("/api/live")[0], 200)
        self.assertEqual([(c.kwargs["text"], c.kwargs["lines"]) for c in listed.call_args_list], [(True, self.app.lines), (False, self.app.lines)])
        status, _, body = self.get("/api/live/session?id=s1")
        self.assertEqual((status, json.loads(body)["session_id"]), (200, "s1"))
        self.assertEqual(self.get("/api/live/session?id=s1&after=yesterday")[0], 400)
        self.assertEqual(self.get("/api/live/session?id=nope")[0], 404)
        status, _, body = self.get("/api/agents?sessions=s1,nope")
        self.assertEqual((status, [s["session_id"] for s in json.loads(body)["sessions"]]), (200, ["s1"]))
        self.assertEqual(json.loads(self.get("/api/agents")[2])["sessions"], [])
        self.assertEqual(self.get("/api/agents?sessions=s1,a%22b")[0], 400)
        self.assertEqual([self.get(f"/api/agents?sessions={q}")[0] for q in ("s1,,nope", "s1,", ",")], [400, 400, 400])
        self.assertEqual(self.get("/api/agents?sessions=s1", host="evil:8765")[0], 403)

    def test_ingest_command_reads_usage_data(self):
        tmp = tempfile.mkdtemp()
        r = subprocess.run([sys.executable, "-m", "ai_ledger", "ingest", "--db", os.path.join(tmp, "x.duckdb"),
                            "--projects", os.path.join(tmp, "p"), "--codex", os.path.join(tmp, "c"), "--usage-data", USAGE_DATA],
                           capture_output=True, text=True, timeout=60)
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertIn("'usage_files': 6, 'usage_skipped': 2", r.stdout)
        self.assertNotIn("SENTINEL", r.stdout + r.stderr)

    def test_host_check_on_the_default_and_a_custom_port(self):
        self.assertEqual(self.get("/usage", host="example.com")[0], 403)  # a foreign host, on the default port
        self.assertEqual(self.get("/assets/x.js", host="evil:8765")[0], 403)
        self.assertEqual(self.get("/metrics", host="mac.example.ts.net")[0], 403)  # no --metrics-host given
        httpd = ThreadingHTTPServer(("127.0.0.1", 0), app.handler(app.App(self.con, {}, pollers=[]), 8766,
                                                                  [app.host_header("Mac.example.ts.net")],
                                                                  [app.host_header("Box.example.ts.net:8445")]))
        threading.Thread(target=httpd.serve_forever, daemon=True).start()
        self.addCleanup(httpd.server_close)
        self.addCleanup(httpd.shutdown)
        self.assertEqual(self.get("/", host="127.0.0.1:8766", server=httpd)[0], 302)
        status, headers, _ = self.get("/usage", host="localhost:8766", server=httpd)
        self.assertEqual((status, headers["Location"]), (301, "http://127.0.0.1:8766/usage"))
        self.assertEqual(self.get("/usage", host=f"127.0.0.1:{app.PORT}", server=httpd)[0], 403)
        # A --metrics-host name opens /metrics only, whatever its case.
        self.assertEqual(self.get("/metrics", host="mac.EXAMPLE.ts.net", server=httpd)[0], 200)
        self.assertEqual(self.get("/api/status", host="mac.example.ts.net", server=httpd)[0], 403)
        self.assertEqual(self.get("/usage", host="mac.example.ts.net", server=httpd)[0], 403)
        # A --proxy-host name opens every route. Its https origin is same-site; another site's is not.
        box, mine = "box.example.ts.net:8445", {"Origin": "https://box.example.ts.net:8445"}
        self.assertEqual(self.get("/usage", host=box, server=httpd)[0], 200)
        self.assertEqual(self.get("/", host=box, server=httpd)[1]["Location"], "/usage")
        self.assertEqual(self.request("GET", "/api/status", mine, host=box, server=httpd)[0], 200)
        self.assertEqual(self.request("POST", "/api/errors/fix", mine, host=box, server=httpd)[0], 400)  # past both checks, to the body
        self.assertEqual(self.request("POST", "/api/errors/fix", {"Origin": "https://evil.example"}, host=box, server=httpd)[0], 403)
        self.assertEqual(self.request("POST", "/api/errors/fix", {"Sec-Fetch-Site": "cross-site"}, host=box, server=httpd)[0], 403)
        self.assertEqual(self.request("GET", "/api/status", {"Origin": "http://127.0.0.1:8766"}, host=box, server=httpd)[0], 403)
        self.assertEqual(self.get("/usage", host="box.example.ts.net", server=httpd)[0], 403)  # the port is part of the name
        with self.assertRaises(argparse.ArgumentTypeError):
            app.host_header("mac.example.ts.net/metrics")

    def test_port_in_use(self):
        with socket.socket() as held:
            held.bind(("127.0.0.1", 0))
            held.listen()
            port = held.getsockname()[1]
            with self.assertRaises(SystemExit) as cm:
                app.serve(self.con, {}, port)
        self.assertEqual(self.con.execute("SELECT current_setting('memory_limit')").fetchone()[0], "488.2 MiB")  # 512MB, as DuckDB shows it
        self.assertEqual(self.con.execute("SELECT current_setting('threads')").fetchone()[0], app.THREADS)
        self.assertIn(f"127.0.0.1:{port}", str(cm.exception.code))
        self.assertIn("--port", str(cm.exception.code))

    def test_opens_only_where_a_browser_is_visible(self):
        with mock.patch.object(sys.stdout, "isatty", return_value=False):
            self.assertFalse(app.can_open())
        with mock.patch.object(sys.stdout, "isatty", return_value=True), mock.patch.object(sys, "platform", "linux"), \
                mock.patch.dict(os.environ, {}, clear=True):
            self.assertFalse(app.can_open())
        with mock.patch.object(sys.stdout, "isatty", return_value=True), mock.patch.object(sys, "platform", "linux"), \
                mock.patch.dict(os.environ, {"WAYLAND_DISPLAY": "wayland-0"}, clear=True):
            self.assertTrue(app.can_open())
        with mock.patch.object(sys.stdout, "isatty", return_value=True), mock.patch.object(sys, "platform", "darwin"):
            self.assertTrue(app.can_open())

    def test_version_opens_no_store(self):
        out = io.StringIO()
        with mock.patch.object(store, "open_store") as opened, contextlib.redirect_stdout(out), self.assertRaises(SystemExit) as cm:
            app.main(["--version"])
        self.assertEqual(cm.exception.code, 0)
        self.assertEqual(out.getvalue(), f"ai-ledger {importlib.metadata.version('ai-ledger')}\n")
        opened.assert_not_called()

    def test_user_files_sit_next_to_the_store(self):
        seen = {}

        def refuse(db):
            seen.update(prices=metrics.USER_PRICES, automated=metrics.USER_AUTOMATED, workloads=prom.USER_WORKLOADS)
            raise store.StoreBusy("busy")
        with mock.patch.object(metrics, "USER_PRICES"), mock.patch.object(metrics, "USER_AUTOMATED"), mock.patch.object(prom, "USER_WORKLOADS"), \
                mock.patch.object(store, "open_store", side_effect=refuse), contextlib.redirect_stderr(io.StringIO()), self.assertRaises(SystemExit):
            app.main(["--db", "/data/ledger/x.duckdb"])
        self.assertEqual(seen, dict(prices="/data/ledger/prices.json", automated="/data/ledger/automated.json",
                                    workloads="/data/ledger/workloads.json"))

    def test_day(self):
        status, _, body = self.get("/api/day?day=2026-11-04&range=0")
        got = json.loads(body)
        self.assertEqual((status, got["day"], [(t["tool"], t["calls"]) for t in got["tools"]]), (200, "2026-11-04", [("Bash", 1)]))
        status, _, body = self.get("/api/day?day=2026-11-02&days=7&range=0")
        self.assertEqual((status, json.loads(body)["days"]), (200, 7))
        self.assertEqual(self.get("/api/sessions?day=2026-11-02&days=7&range=0")[0], 200)
        status, _, body = self.get("/api/calendar")
        self.assertEqual((status, sorted(json.loads(body))), (200, ["automated", "days", "end", "first", "project", "source", "start"]))
        for path in ("/api/calendar?source=gemini", "/api/day", "/api/day?day=nope", "/api/day?day=2026-11-04&range=-1", "/api/day?day=2026-11-02&days=3",
                     "/api/sessions?day=2026-11-02&days=3", "/api/day?day=2026-11-02&days=x", "/api/sessions?days=3",
                     "/api/sessions?days=7", "/api/sessions?day=2026-11-02&days=", "/api/day?day=2026-11-02&days="):
            self.assertEqual(self.get(path)[0], 400, path)

    def test_store_not_moved_exits(self):
        err = io.StringIO()
        with mock.patch.object(store, "open_store", side_effect=store.StoreNotMoved("cannot move the store a to b")), \
                contextlib.redirect_stderr(err), self.assertRaises(SystemExit) as cm:
            app.main([])
        self.assertEqual((cm.exception.code, err.getvalue()), (1, "cannot move the store a to b\n"))


class FixEndpointTest(unittest.TestCase):
    """POST /api/errors/fix, /mute and /fixes/import: the Errors page's marks, written to the store and answered as the full marks object."""

    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.con = store.open_store(os.path.join(self.tmp, "d", "x.duckdb"))
        self.app = app.App(self.con, {}, pollers=[])
        self.httpd = ThreadingHTTPServer(("127.0.0.1", 0), app.handler(self.app))
        threading.Thread(target=self.httpd.serve_forever, daemon=True).start()
        self.addCleanup(self.con.close)
        self.addCleanup(self.httpd.server_close)
        self.addCleanup(self.httpd.shutdown)
        self.today = metrics.local_today(self.con.cursor())

    def post(self, body, host=f"{app.HOST}:{app.PORT}", ctype="application/json", path="/api/errors/fix", length=None):
        raw = body if isinstance(body, bytes) else json.dumps(body).encode()
        h = http.client.HTTPConnection("127.0.0.1", self.httpd.server_address[1])
        headers = {"Host": host, "Content-Length": str(len(raw) if length is None else length)}
        if ctype:
            headers["Content-Type"] = ctype
        h.request("POST", path, body=raw, headers=headers)
        r = h.getresponse()
        text = r.read()
        return r.status, json.loads(text) if text and r.getheader("Content-Type", "").startswith("application/json") else text

    def get(self, path, host=f"{app.HOST}:{app.PORT}"):
        h = http.client.HTTPConnection("127.0.0.1", self.httpd.server_address[1])
        h.request("GET", path, headers={"Host": host})
        r = h.getresponse()
        text = r.read()
        return r.status, json.loads(text) if text and r.getheader("Content-Type", "").startswith("application/json") else text

    def marks(self):
        return {c: d.isoformat() for c, d in self.con.execute("SELECT category, fixed_on FROM error_marks WHERE fixed_on IS NOT NULL").fetchall()}

    def answer(self, fixes=None, muted=None, undone=None):
        return {"fixes": fixes or {}, "muted": muted or [], "undone": undone or []}

    def rows(self):
        return self.con.execute("SELECT category, fixed_on IS NULL FROM error_marks ORDER BY 1").fetchall()

    def test_sets_replaces_and_removes_a_marker(self):
        today = self.today.isoformat()
        self.assertEqual(self.post({"category": "x", "day": "2026-11-04"}), (200, self.answer({"x": "2026-11-04"})))
        self.assertEqual(self.post({"category": "y", "day": today}), (200, self.answer({"x": "2026-11-04", "y": today})))
        self.assertEqual(self.post({"category": "x", "day": "2026-10-01"}), (200, self.answer({"x": "2026-10-01", "y": today})))
        self.assertEqual(self.post({"category": "x", "day": None}), (200, self.answer({"y": today}, undone=["x"])))
        self.assertEqual(self.post({"category": "x", "day": None}), (200, self.answer({"y": today}, undone=["x"])))  # removing a missing one is fine
        self.assertEqual(self.marks(), {"y": today})
        self.assertEqual(metrics.errors_payload(self.con.cursor())["fixes"], {"y": today})

    def test_refuses_what_is_not_valid(self):
        tomorrow = (self.today + timedelta(days=1)).isoformat()
        good = {"category": "x", "day": "2026-11-04"}
        bad = [
            ({**good, "day": tomorrow}, "future"), ({**good, "day": "2026-02-30"}, "not a date"), ({**good, "day": "20261104"}, "basic format"),
            ({**good, "day": "2026-W45-3"}, "week format"), ({**good, "day": "２０２６-１１-０４"}, "full-width digits"),
            ({**good, "day": " 2026-11-04"}, "space"), ({**good, "day": 20261104}, "number"), ({"category": "x"}, "no day"),
            ({**good, "category": ""}, "empty"), ({**good, "category": "c" * 101}, "too long"), ({**good, "category": 7}, "number category"),
            ({"day": "2026-11-04"}, "no category"), ([good], "array"), ("x", "string"), (None, "null"),
        ]
        for body, why in bad:
            status, got = self.post(body)
            self.assertEqual(status, 400, why)
            self.assertIsInstance(got["error"], str, why)
        today = self.today.isoformat()
        self.assertEqual(self.post({"category": "c" * 100, "day": today}), (200, self.answer({"c" * 100: today})))
        self.assertEqual(self.marks(), {"c" * 100: today})  # none of the refused ones wrote

    def test_refuses_what_is_not_json_or_too_big(self):
        self.assertEqual(self.post(b"{nope", length=5)[0], 400)
        self.assertEqual(self.post(b"\xff\xfe")[0], 400)
        self.assertEqual(self.post(b"[" * 3000)[0], 400)  # deeper than the JSON parser goes
        self.assertEqual(self.post(b"")[0], 400)
        self.assertEqual(self.post({"category": "x" * app.MAX_BODY, "day": None})[0], 400)
        self.assertEqual(self.post({"category": "x", "day": None}, ctype="text/plain")[0], 400)  # a form post from another site
        self.assertEqual(self.post({"category": "x", "day": None}, ctype=None)[0], 400)
        self.assertEqual(self.post({"category": "x", "day": "2026-11-04"}, ctype="application/json; charset=utf-8")[0], 200)
        self.assertEqual(self.marks(), {"x": "2026-11-04"})

    IMPORT = "/api/errors/fixes/import"

    def test_import_adds_what_the_store_lacks_and_keeps_what_it_has(self):
        self.post({"category": "kept", "day": "2026-11-01"})
        self.assertEqual(self.post({"fixes": {"kept": "2026-10-01", "new": "2026-10-02"}}, path=self.IMPORT),
                         (200, self.answer({"kept": "2026-11-01", "new": "2026-10-02"})))
        self.assertEqual(self.marks(), {"kept": "2026-11-01", "new": "2026-10-02"})
        self.assertEqual(self.post({"fixes": {}}, path=self.IMPORT), (200, self.answer({"kept": "2026-11-01", "new": "2026-10-02"})))

    def test_an_import_after_an_undo_changes_nothing(self):
        """Another tab's import, delayed behind this tab's Undo, must not bring the marker back."""
        self.post({"category": "x", "day": "2026-11-04"})
        self.post({"category": "x", "day": None})
        self.assertEqual(self.rows(), [("x", True)])
        self.assertEqual(self.post({"fixes": {"x": "2026-11-04", "y": "2026-11-03"}}, path=self.IMPORT), (200, self.answer({"y": "2026-11-03"}, undone=["x"])))
        self.assertEqual(self.marks(), {"y": "2026-11-03"})
        self.assertEqual(self.post({"category": "x", "day": "2026-11-05"})[1], self.answer({"x": "2026-11-05", "y": "2026-11-03"}))  # a mark after the undo

    def test_an_import_adds_the_marker_of_a_type_another_browser_muted(self):
        """Browser B mutes git; browser A, which kept a fix day in its storage, imports it: the marker must not be lost."""
        self.post({"category": "git", "muted": True}, path=self.MUTE)
        self.assertEqual(self.post({"fixes": {"git": "2026-11-04"}}, path=self.IMPORT), (200, self.answer({"git": "2026-11-04"}, ["git"])))
        self.post({"category": "git", "day": None})
        self.assertEqual(self.post({"fixes": {"git": "2026-11-04"}}, path=self.IMPORT), (200, self.answer({}, ["git"], ["git"])))  # an undone one stays so

    def test_a_store_error_answers_500_and_frees_the_lock(self):
        for path, body, fn in (("/api/errors/fix", {"category": "x", "day": None}, "set_error_fix"),
                               (self.MUTE, {"category": "x", "muted": True}, "set_error_muted"),
                               (self.IMPORT, {"fixes": {"x": "2026-11-04"}}, "import_error_fixes")):
            err = io.StringIO()
            with mock.patch.object(store, fn, side_effect=duckdb.Error("secret-detail")), contextlib.redirect_stderr(err):
                self.assertEqual(self.post(body, path=path), (500, {"error": "internal error"}), fn)
            self.assertIn("Error: secret-detail", err.getvalue())
            self.assertNotIn("category", err.getvalue())  # the request body is not logged
            self.assertTrue(self.app.lock.acquire(timeout=1), fn)
            self.app.lock.release()
        self.assertEqual(self.post({"category": "x", "day": None})[0], 200)  # the server still answers
        err = io.StringIO()  # a read answers too, instead of dropping the connection, and logs the type only
        with mock.patch.object(metrics, "error_marks", side_effect=duckdb.OutOfMemoryException("secret-detail")), contextlib.redirect_stderr(err):
            self.assertEqual(self.get("/api/errors/marks"), (500, {"error": "internal error"}))
        self.assertIn("OutOfMemoryException", err.getvalue())
        self.assertNotIn("secret-detail", err.getvalue())

    def test_marks_are_read_alone(self):
        self.assertEqual(self.get("/api/errors/marks"), (200, self.answer()))
        self.post({"category": "x", "day": "2026-11-04"})
        self.post({"category": "y", "day": "2026-11-04"})
        self.post({"category": "y", "day": None})
        self.post({"category": "z", "muted": True}, path=self.MUTE)
        self.post({"category": "w", "muted": True}, path=self.MUTE)
        self.post({"category": "w", "muted": False}, path=self.MUTE)
        self.assertEqual(self.get("/api/errors/marks"), (200, self.answer({"x": "2026-11-04"}, ["z"], ["y"])))
        self.assertEqual(self.get("/api/errors/marks", host="example.com")[0], 403)
        self.assertEqual(self.get("/api/errors/marks", host="localhost:8765")[0], 301)
        self.assertEqual(self.get("/api/errors/fixes")[0], 404)  # replaced: the endpoint was never released
        self.assertEqual(self.post({}, path="/api/errors/other")[0], 404)  # nor does any other POST answer

    MUTE = "/api/errors/mute"

    def test_mutes_and_unmutes_a_type_and_keeps_its_fix_day(self):
        self.post({"category": "x", "day": "2026-11-04"})
        self.assertEqual(self.post({"category": "x", "muted": True}, path=self.MUTE), (200, self.answer({"x": "2026-11-04"}, ["x"])))
        self.assertEqual(self.post({"category": "b", "muted": True}, path=self.MUTE), (200, self.answer({"x": "2026-11-04"}, ["b", "x"])))
        self.assertEqual(self.post({"category": "x", "muted": True}, path=self.MUTE)[0], 200)  # twice is fine
        self.assertEqual(self.post({"category": "x", "day": None})[1], self.answer({}, ["b", "x"], ["x"]))  # an undo keeps muted
        self.assertEqual(self.post({"category": "b", "muted": False}, path=self.MUTE), (200, self.answer({}, ["x"], ["x"])))
        self.assertEqual(metrics.errors_payload(self.con.cursor())["muted"], ["x"])

    def test_refuses_a_mute_that_is_not_valid(self):
        good = {"category": "x", "muted": True}
        bad = [({**good, "muted": "true"}, "string"), ({**good, "muted": 1}, "number"), ({**good, "muted": None}, "null"), ({"category": "x"}, "no muted"),
               ({**good, "category": ""}, "empty"), ({**good, "category": "c" * 101}, "too long"), ({**good, "category": 7}, "number category"),
               ({"muted": True}, "no category"), ([good], "array"), ("x", "string body"), (None, "null body")]
        for body, why in bad:
            status, got = self.post(body, path=self.MUTE)
            self.assertEqual(status, 400, why)
            self.assertIsInstance(got["error"], str, why)
        self.assertEqual(self.post(good, ctype="text/plain", path=self.MUTE)[0], 400)
        self.assertEqual(self.post(good, ctype=None, path=self.MUTE)[0], 400)
        self.assertEqual(self.post({**good, "pad": "p" * app.MAX_BODY}, path=self.MUTE)[0], 400)
        self.assertEqual(self.post(good, host="example.com", path=self.MUTE)[0], 403)
        self.assertEqual(self.post(good, host="localhost:8765", path=self.MUTE)[0], 301)
        self.assertEqual(self.rows(), [])  # none of the refused ones wrote
        self.assertEqual(self.post({"category": "c" * 100, "muted": True}, path=self.MUTE)[0], 200)

    def test_import_skips_an_entry_that_is_not_valid_and_takes_the_rest(self):
        tomorrow = (self.today + timedelta(days=1)).isoformat()
        got = self.post({"fixes": {"ok": "2026-11-04", "": "2026-11-04", "c" * 101: "2026-11-04", "future": tomorrow, "notdate": "2026-02-30",
                                   "basic": "20261104", "num": 20261104, "none": None, "list": ["2026-11-04"], "c" * 100: "2026-11-03"}},
                         path=self.IMPORT)
        self.assertEqual(got, (200, self.answer({"ok": "2026-11-04", "c" * 100: "2026-11-03"})))
        self.assertEqual(self.marks(), got[1]["fixes"])

    def test_import_refuses_what_is_not_valid_as_a_body(self):
        big = {"fixes": {f"c{i}": "2026-11-04" for i in range(app.MAX_IMPORT + 1)}}
        for body, why in [({}, "no fixes"), ({"fixes": [["x", "2026-11-04"]]}, "array"), ({"fixes": "x"}, "string"), ({"fixes": None}, "null"),
                          ([], "array body"), (big, "too many")]:
            self.assertEqual(self.post(body, path=self.IMPORT)[0], 400, why)
        self.assertEqual(self.post({"fixes": {}}, ctype="text/plain", path=self.IMPORT)[0], 400)
        self.assertEqual(self.post(b"x" * (app.MAX_IMPORT_BODY + 1), path=self.IMPORT)[0], 400)
        self.assertEqual(self.post(b"{nope", path=self.IMPORT)[0], 400)
        self.assertEqual(self.post({"fixes": {"x": "2026-11-04"}}, host="example.com", path=self.IMPORT)[0], 403)
        # The body of the single write is still capped at 4096 bytes, the import's is larger.
        self.assertEqual(self.post({"category": "x", "day": None, "pad": "p" * app.MAX_BODY})[0], 400)
        self.assertEqual(self.post({"fixes": {"x": "2026-11-04"}, "pad": "p" * app.MAX_BODY}, path=self.IMPORT)[0], 200)
        self.assertEqual(self.marks(), {"x": "2026-11-04"})

    def test_waits_for_a_running_ingest(self):
        """The ingest holds app.lock while it writes: a marker waits for it and is stored right after."""
        self.app.lock.acquire()
        done = []
        t = threading.Thread(target=lambda: done.append(self.post({"category": "x", "day": "2026-11-04"})))
        t.start()
        time.sleep(0.3)
        self.assertEqual((done, self.marks()), ([], {}))
        self.app.lock.release()
        t.join(5)
        self.assertEqual((done, self.marks()), ([(200, self.answer({"x": "2026-11-04"}))], {"x": "2026-11-04"}))

    def test_stays_consistent_next_to_a_busy_ingest(self):
        stop = threading.Event()

        def ingest():
            while not stop.is_set():
                self.app.ingest(usage=False)
        t = threading.Thread(target=ingest)
        t.start()
        try:
            for i in range(30):
                self.assertEqual(self.post({"category": f"c{i % 3}", "day": "2026-11-04" if i % 2 else None})[0], 200)
        finally:
            stop.set()
            t.join(10)
        self.assertEqual(self.marks(), {"c0": "2026-11-04", "c2": "2026-11-04"})  # the last write for each of the three


class LoopTest(unittest.TestCase):
    """App.loop: everything every INTERVAL; transcripts every LIVE_INTERVAL only while a Live page is connected."""

    def run_loop(self, steps):
        calls = self.calls = []
        self.alerts = []

        def ingest(con, roots, log=None, usage=True):
            calls.append(usage)
            return dict(files=0, lines=0, inserted=0, sessions=set(), seconds=0)

        a = app.App(None, {}, pollers=[])
        a.refresh_alert = lambda: self.alerts.append(1)
        with mock.patch.object(app, "INTERVAL", 0.5), mock.patch.object(app, "LIVE_INTERVAL", 0.05), \
                mock.patch.object(store, "ingest", side_effect=ingest):
            t = threading.Thread(target=a.loop)
            t.start()
            seen = []
            for step in steps:
                step(a)
                n = len(calls)
                time.sleep(0.4)
                seen.append(calls[n:])
            a.stop(t)
        return seen

    def test_fast_pass_only_while_watched(self):
        idle, watched, after = self.run_loop([lambda a: None, lambda a: a.watch(1), lambda a: a.watch(-1)])
        self.assertNotIn(False, idle)
        self.assertGreaterEqual(watched.count(False), 4)  # every 50 ms over 400 ms
        self.assertLessEqual(watched.count(True), 1)  # usage data stays on INTERVAL
        self.assertLessEqual(after.count(False), 1)  # at most the pass already waiting when the page left

    def test_alert_is_computed_once_per_full_cycle_not_per_fast_pass(self):
        self.run_loop([lambda a: a.watch(1), lambda a: a.watch(-1)])
        self.assertGreaterEqual(self.calls.count(False), 4)  # fast passes ran
        self.assertEqual(len(self.alerts), self.calls.count(True))  # one alert per full cycle, none per fast pass

    def test_changes_since(self):
        a = app.App(None, {}, pollers=[])
        a.publish({"s1"})
        a.publish({"s2", "s1"})
        self.assertEqual(a.changes_since(0, 0), (2, {"s1", "s2"}))
        self.assertEqual(a.changes_since(1, 0), (2, {"s1", "s2"}))
        self.assertEqual(a.changes_since(2, 0.01), (2, frozenset()))
        for i in range(70):
            a.publish({f"x{i}"})
        self.assertEqual(a.changes_since(2, 0), (72, None))  # older than the log: refetch everything


class LimitsAlertTest(unittest.TestCase):
    """App.refresh_alert: the nav's alert, computed after a full cycle and kept for /api/status."""

    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.con = store.open_store(os.path.join(self.tmp, "d", "x.duckdb"))
        self.addCleanup(self.con.close)
        self.app = app.App(self.con, {}, pollers=[])

    def window(self, **kw):
        return dict(dict(provider="codex", provider_label="Codex", label="weekly", current=95.0, at_limit=False, forecast=None,
                         resets_at="2026-11-14T12:00:00", measured=True), **kw)

    def test_none_before_a_cycle(self):
        self.assertIsNone(self.app.limits_alert)
        self.assertIsNone(self.app.status()["limits_alert"])
        self.assertIsNone(self.app.status()["limits_peak"])

    def test_the_fullest_window_is_kept_with_the_alert(self):
        ws = [self.window(current=40.0), self.window(provider="claude", provider_label="Claude Code", label="5-hour", current=62.0, measured=False)]
        with mock.patch.object(limits, "payload", return_value=dict(windows=ws)):
            self.app.refresh_alert()
        got = self.app.status()
        self.assertEqual((got["limits_alert"], got["limits_peak"]),
                         (None, dict(provider="claude", provider_label="Claude Code", label="5-hour", current=62.0, measured=False)))
        self.assertEqual(self.app.limit_windows, ws)  # kept for /metrics
        with mock.patch.object(limits, "payload", side_effect=RuntimeError("secret text")), contextlib.redirect_stderr(io.StringIO()):
            self.app.refresh_alert()
        self.assertIsNone(self.app.status()["limits_peak"])  # a failure clears both, and the windows
        self.assertEqual(self.app.limit_windows, [])

    def test_the_waiting_count_is_worked_out_on_a_status_request_and_kept_for_a_while(self):
        with mock.patch.object(live, "waiting", side_effect=[2, 5]) as waiting:
            self.assertEqual([self.app.status()["live_waiting"] for _ in range(3)], [2, 2, 2])  # one read for any number of pages
            self.assertEqual(waiting.call_count, 1)
            with mock.patch.object(app, "WAITING_TTL", 0):
                self.assertEqual(self.app.status()["live_waiting"], 5)

    def test_concurrent_status_requests_work_out_the_waiting_count_once(self):
        # The server answers each request on its own thread: five pages asking at once, with nothing kept yet, cost one read.
        callers, gate, out = 5, threading.Barrier(5), []

        def slow(_cur, **_):
            time.sleep(0.05)  # long enough for every caller to reach the cache while the first fills it
            return 3

        def ask():
            gate.wait()
            out.append(self.app.live_waiting())

        with mock.patch.object(live, "waiting", side_effect=slow) as waiting:
            threads = [threading.Thread(target=ask) for _ in range(callers)]
            for t in threads:
                t.start()
            for t in threads:
                t.join(5)
        self.assertEqual(waiting.call_count, 1)
        self.assertEqual(out, [3] * callers)

    def test_a_failed_waiting_count_is_none_and_names_the_type_only(self):
        err = io.StringIO()
        with mock.patch.object(live, "waiting", side_effect=RuntimeError("secret text")), contextlib.redirect_stderr(err):
            self.assertIsNone(self.app.status()["live_waiting"])
        self.assertEqual(err.getvalue(), "live waiting failed: RuntimeError\n")

    def test_kept_after_a_cycle(self):
        with mock.patch.object(limits, "payload", return_value=dict(windows=[self.window()])) as payload:
            self.app.refresh_alert()
        self.assertEqual(self.app.status()["limits_alert"], dict(kind="high", provider="codex", provider_label="Codex", label="weekly",
                                                                  current=95.0, at="2026-11-14T12:00:00", resets_at="2026-11-14T12:00:00", measured=True, count=1))
        args, kwargs = payload.call_args  # the /api/limits route's call, with no filters
        self.assertEqual((args[1:], kwargs), ((), dict(polls={})))
        with mock.patch.object(limits, "payload", return_value=dict(windows=[self.window(current=10.0)])):
            self.app.refresh_alert()
        self.assertIsNone(self.app.limits_alert)  # the next cycle clears it when no window is in alert

    def test_a_failure_leaves_none_and_raises_nothing(self):
        with mock.patch.object(limits, "payload", return_value=dict(windows=[self.window()])):
            self.app.refresh_alert()
        self.assertIsNotNone(self.app.limits_alert)
        err = io.StringIO()
        with mock.patch.object(limits, "payload", side_effect=RuntimeError("secret text")), contextlib.redirect_stderr(err):
            self.app.refresh_alert()
        self.assertIsNone(self.app.limits_alert)
        self.assertEqual(err.getvalue(), "limits alert failed: RuntimeError\n")  # the type only, never the message

    def test_the_loop_goes_on_after_a_failure(self):
        cycles = []
        with mock.patch.object(app, "INTERVAL", 0.05), mock.patch.object(limits, "payload", side_effect=lambda *a, **k: cycles.append(1) or 1 / 0), \
                mock.patch.object(store, "ingest", return_value=dict(files=0, lines=0, inserted=0, sessions=set(), seconds=0)), \
                contextlib.redirect_stderr(io.StringIO()):
            t = threading.Thread(target=self.app.loop)
            t.start()
            time.sleep(0.3)
            self.app.stop(t)
        self.assertGreaterEqual(len(cycles), 2)
        self.assertIsNone(self.app.limits_alert)


class LiveEventsTest(unittest.TestCase):
    """/api/live/events: one changed notice per ingest that stored lines, ids only, and the count of Live pages."""

    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.root = os.path.join(self.tmp, "projects")
        os.makedirs(os.path.join(self.root, "proj"))
        self.con = store.open_store(os.path.join(self.tmp, "d", "x.duckdb"))
        self.app = app.App(self.con, dict(claude=self.root, codex=os.path.join(self.tmp, "codex")), pollers=[])
        self.httpd = ThreadingHTTPServer(("127.0.0.1", 0), app.handler(self.app))
        threading.Thread(target=self.httpd.serve_forever, daemon=True).start()

    def tearDown(self):
        self.app.stopping.set()  # end open streams, so no handler thread outlives the connection
        with self.app.changed:
            self.app.changed.notify_all()
        self.wait(lambda: self.app.watchers == 0)
        self.httpd.shutdown()
        self.httpd.server_close()
        self.con.close()

    def connect(self):
        h = http.client.HTTPConnection("127.0.0.1", self.httpd.server_address[1], timeout=5)
        h.request("GET", "/api/live/events", headers={"Host": f"{app.HOST}:{app.PORT}"})
        r = h.getresponse()
        self.assertEqual((r.status, r.getheader("Content-Type")), (200, "text/event-stream"))
        self.assertEqual(r.readline(), b"retry: 2000\n")
        r.readline()
        self.wait(lambda: self.app.watchers == 1)
        return h, r

    def wait(self, cond):
        end = time.monotonic() + 3
        while not cond():
            self.assertLess(time.monotonic(), end, "timed out")
            time.sleep(0.01)

    def append(self, name, sid, text):
        with open(os.path.join(self.root, "proj", name), "a") as fh:
            fh.write(json.dumps(dict(type="user", uuid=f"{sid}-{text}", sessionId=sid, timestamp="2026-11-10T10:00:00Z",
                                     message=dict(role="user", content=text))) + "\n")

    def test_stream_carries_the_security_headers_and_refuses_cross_site(self):
        h, r = self.connect()
        self.assertEqual((r.getheader("X-Content-Type-Options"), r.getheader("Cross-Origin-Resource-Policy")), ("nosniff", "same-origin"))
        refused = http.client.HTTPConnection("127.0.0.1", self.httpd.server_address[1], timeout=5)
        refused.request("GET", "/api/live/events", headers={"Host": f"{app.HOST}:{app.PORT}", "Sec-Fetch-Site": "cross-site"})
        self.assertEqual(refused.getresponse().status, 403)
        self.assertEqual(self.app.watchers, 1)  # the refused request never counted as a Live page
        refused.close()
        h.close()

    def test_notice_names_the_session_and_holds_no_text(self):
        h, r = self.connect()
        self.append("a.jsonl", "s1", "SENTINEL-secret")
        self.app.ingest(usage=False)
        self.assertEqual(r.readline(), b"event: changed\n")
        data = r.readline()
        self.assertEqual(json.loads(data[len(b"data: "):]), dict(sessions=["s1"]))
        self.assertNotIn(b"SENTINEL", data)
        h.close()

    def test_last_change_moves_only_when_lines_land(self):
        self.app.ingest(usage=False)
        self.assertIsNone(self.app.state["last_change"])
        self.append("a.jsonl", "s1", "hello")
        with mock.patch.object(app, "datetime", mock.Mock(now=lambda tz: datetime(2026, 11, 10, 10, tzinfo=tz))):
            self.app.ingest(usage=False)
        self.assertEqual(self.app.state["last_change"], "2026-11-10T10:00:00+00:00")
        self.app.ingest(usage=False)
        self.assertEqual(self.app.state["last_change"], "2026-11-10T10:00:00+00:00")
        self.assertNotEqual(self.app.state["last_ingest"], self.app.state["last_change"])

    def test_last_change_moves_when_a_limit_poll_stores_a_reading(self):
        class Poll:
            state = dict(last_ok=None)
            def due(self): return True
            def run(self, con, lock): self.state["last_ok"] = "2026-11-10T10:00:00+00:00"
        self.app.pollers = [Poll()]
        self.app.poll()
        first = self.app.state["last_change"]
        self.assertIsNotNone(first)
        with mock.patch.object(app, "datetime", mock.Mock(now=lambda tz: datetime(2030, 1, 1, tzinfo=tz))):
            self.app.poll()  # the poll stored nothing new
        self.assertEqual(self.app.state["last_change"], first)

    def test_no_notice_when_nothing_new(self):
        with mock.patch.object(app, "KEEPALIVE", 0.2):
            h, r = self.connect()
            self.app.ingest(usage=False)
            self.assertEqual(r.readline(), b": keep-alive\n")
            h.close()

    def test_closing_the_page_lowers_the_count(self):
        with mock.patch.object(app, "KEEPALIVE", 0.05):
            h, r = self.connect()
            r.close()
            h.close()
            self.wait(lambda: self.app.watchers == 0)

    def test_stop_returns_with_a_page_connected(self):
        loop = threading.Thread(target=self.app.loop)
        loop.start()
        h, r = self.connect()
        self.app.stop(loop)
        self.assertFalse(loop.is_alive())
        self.wait(lambda: self.app.watchers == 0)
        h.close()


STUB_CLAUDE = """#!{python}
import json, os, sys, time
mode = os.environ.get("STUB_MODE", "ok")
with open(os.environ["STUB_LOG"], "w") as fh:
    json.dump(dict(argv=sys.argv[1:], cwd=os.getcwd(), stdin=sys.stdin.read()), fh)
if mode == "sleep":
    time.sleep(10)
if mode == "fail":
    sys.stderr.write("x" * 1000 + "boom: no auth")
    sys.exit(3)
if mode == "garbage":
    print("not json")
    sys.exit(0)
print(json.dumps(dict(type="result", is_error=mode == "is_error", result="bad thing" if mode == "is_error" else "", session_id="new-session")))
"""


class MeasureTest(unittest.TestCase):
    """POST /api/context/measure: the app picks the folder and the model from the store, runs claude -p /context there, ingests."""

    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.con = store.open_store(os.path.join(self.tmp, "d", "x.duckdb"))
        self.app = app.App(self.con, {}, pollers=[])
        self.httpd = ThreadingHTTPServer(("127.0.0.1", 0), app.handler(self.app))
        threading.Thread(target=self.httpd.serve_forever, daemon=True).start()
        self.addCleanup(self.con.close)
        self.addCleanup(self.httpd.server_close)
        self.addCleanup(self.httpd.shutdown)
        self.now = datetime.now().replace(microsecond=0)  # naive, as the store keeps UTC; a day either way makes no odds here
        self.old_dir, self.new_dir = os.path.join(self.tmp, "old"), os.path.join(self.tmp, "new")
        os.makedirs(self.old_dir)
        os.makedirs(self.new_dir)
        ts = lambda days: (self.now - timedelta(days=days)).isoformat(" ")
        store.insert(self.con.cursor(), "sessions", ["session_id", "project", "cwd", "first_ts", "last_ts", "source"], [
            ("gone", "foo", os.path.join(self.tmp, "deleted"), ts(1), ts(1), "claude"),  # the latest, but its folder went
            ("s2", "foo", self.new_dir, ts(3), ts(3), "claude"),
            ("s3", "foo", self.old_dir, ts(40), ts(40), "claude"),
            ("cx", "foo", self.tmp, ts(0), ts(0), "codex"),  # Codex's folder is never measured
            ("cxonly", "bar", self.tmp, ts(0), ts(0), "codex"),
            ("nodir", "lost", os.path.join(self.tmp, "deleted"), ts(1), ts(1), "claude"),
        ])
        rows, n = [], iter(range(1000))
        add = lambda session, model, days, k, subagent=False: rows.extend(
            (f"m{next(n)}", session, ts(days), model, subagent) for _ in range(k))
        add("s2", "claude-opus", 5, 3)  # the most used in 30 days
        add("s2", "claude-sonnet", 2, 2)  # newer, but used less
        add("s2", "claude-haiku", 4, 9, subagent=True)  # subagents do not count
        add("gone", "<synthetic>", 1, 9)
        add("s3", "claude-old", 40, 20)  # outside the window
        add("cx", "gpt-5", 1, 20)
        store.insert(self.con.cursor(), "requests", ["message_id", "session_id", "ts", "model", "subagent"], rows)
        self.bin = os.path.join(self.tmp, "bin")
        os.makedirs(self.bin)
        self.log = os.path.join(self.tmp, "argv.json")
        self.stub(os.path.join(self.bin, "claude"))
        env = mock.patch.dict(os.environ, {"PATH": self.bin, "STUB_LOG": self.log, "STUB_MODE": "ok"})
        env.start()
        self.addCleanup(env.stop)

    def stub(self, path):
        with open(path, "w") as fh:
            fh.write(STUB_CLAUDE.replace("{python}", sys.executable))
        os.chmod(path, 0o755)

    def post(self, body, headers=None):
        raw = body if isinstance(body, bytes) else json.dumps(body).encode()
        h = http.client.HTTPConnection("127.0.0.1", self.httpd.server_address[1], timeout=30)
        h.request("POST", "/api/context/measure", body=raw, headers={"Host": f"{app.HOST}:{app.PORT}", "Content-Type": "application/json",
                                                                       "Content-Length": str(len(raw)), **(headers or {})})
        r = h.getresponse()
        text = r.read()
        return r.status, json.loads(text) if r.getheader("Content-Type", "").startswith("application/json") else text

    def ran(self):
        if not os.path.exists(self.log):
            return None
        with open(self.log) as fh:
            return json.load(fh)

    def test_folder_is_the_latest_that_still_exists(self):
        cur = self.con.cursor()
        self.assertEqual(app.measure.folder(cur, "foo"), self.new_dir)
        self.assertEqual(app.measure.folder(cur, "foo", isdir=lambda d: d == self.old_dir), self.old_dir)
        self.assertIsNone(app.measure.folder(cur, "lost"))
        self.assertIsNone(app.measure.folder(cur, "bar"))  # Codex only

    def test_model_is_the_most_used_in_30_days_else_the_latest(self):
        cur = self.con.cursor()
        self.assertEqual(app.measure.model(cur, "foo", self.now), "claude-opus")
        # 60 days on, nothing is in the window: the latest main-thread model that is not <synthetic>
        self.assertEqual(app.measure.model(cur, "foo", self.now + timedelta(days=60)), "claude-sonnet")
        self.assertIsNone(app.measure.model(cur, "lost", self.now))
        self.assertIsNone(app.measure.model(cur, "bar", self.now))  # Codex's models are not Claude Code's

    def test_a_run_measures_in_the_chosen_folder_and_ingests(self):
        status, got = self.post({"project": "foo"})
        self.assertEqual((status, got), (200, dict(session_id="new-session", project="foo", cwd=self.new_dir, model="claude-opus")))
        run = self.ran()
        self.assertEqual(run["argv"], ["-p", "/context", "--model", "claude-opus", "--output-format", "json"])
        self.assertEqual(os.path.realpath(run["cwd"]), os.path.realpath(self.new_dir))
        self.assertEqual(run["stdin"], "")  # stdin is closed
        self.assertIsNotNone(self.app.state["last_ingest"])
        self.assertFalse(self.app.measuring.locked())

    def test_a_project_without_a_model_measures_without_one(self):
        self.con.execute("DELETE FROM requests")
        self.assertEqual(self.post({"project": "foo"})[1]["model"], None)
        self.assertEqual(self.ran()["argv"], ["-p", "/context", "--output-format", "json"])

    def test_a_folder_or_model_in_the_request_is_ignored(self):
        status, got = self.post({"project": "foo", "cwd": self.tmp, "folder": self.tmp, "model": "evil"})
        self.assertEqual((status, got["cwd"], got["model"]), (200, self.new_dir, "claude-opus"))
        self.assertEqual(self.ran()["argv"][3], "claude-opus")
        self.assertEqual(os.path.realpath(self.ran()["cwd"]), os.path.realpath(self.new_dir))

    def test_refuses_a_bad_body(self):
        for body in ([], "foo", None, {}, {"project": ""}, {"project": 7}, {"project": "x" * 501}, b"{nope"):
            status, got = self.post(body)
            self.assertEqual(status, 400, body)
            self.assertIsInstance(got["error"], str)
        self.assertEqual(self.post(b'{"project": "foo"}', {"Content-Type": "text/plain"})[0], 400)
        self.assertIsNone(self.ran())

    def test_unknown_project_or_no_folder_is_not_found(self):
        for project in ("nope", "bar"):  # bar has Codex sessions only
            status, got = self.post({"project": project})
            self.assertEqual((status, got), (404, dict(error="project not found")), project)
        status, got = self.post({"project": "lost"})
        self.assertEqual(status, 404)
        self.assertIn("no folder", got["error"])
        self.assertIsNone(self.ran())

    def test_claude_not_on_path(self):
        os.remove(os.path.join(self.bin, "claude"))
        self.assertEqual(self.post({"project": "foo"}), (503, dict(error="Claude Code was not found on PATH")))

    def test_one_run_at_a_time(self):
        self.app.measuring.acquire()
        try:
            self.assertEqual(self.post({"project": "foo"})[0], 409)
            self.assertIsNone(self.ran())
        finally:
            self.app.measuring.release()
        self.assertEqual(self.post({"project": "foo"})[0], 200)

    def test_the_store_lock_is_free_during_the_run(self):
        seen = []
        real = subprocess.run
        with mock.patch.object(app.measure.subprocess, "run", side_effect=lambda *a, **k: (seen.append(self.app.lock.locked()), real(*a, **k))[1]):
            self.assertEqual(self.post({"project": "foo"})[0], 200)
        self.assertEqual(seen, [False])

    def test_timeout(self):
        os.environ["STUB_MODE"] = "sleep"
        with mock.patch.object(app.measure, "TIMEOUT", 0.5):
            status, got = self.post({"project": "foo"})
        self.assertEqual(status, 504)
        self.assertIn("did not finish", got["error"])
        self.assertFalse(self.app.measuring.locked())

    def test_failures_answer_502_with_the_stderr_tail(self):
        os.environ["STUB_MODE"] = "fail"
        status, got = self.post({"project": "foo"})
        self.assertEqual(status, 502)
        self.assertIn("status 3", got["error"])
        self.assertTrue(got["stderr"].endswith("boom: no auth"))
        self.assertLessEqual(len(got["stderr"]), app.measure.STDERR_TAIL)
        for mode in ("garbage", "is_error"):
            os.environ["STUB_MODE"] = mode
            status, got = self.post({"project": "foo"})
            self.assertEqual(status, 502, mode)
            self.assertIsInstance(got["error"], str)
        self.assertEqual(got["stderr"], "bad thing")  # is_error with no stderr: the result text
        self.assertFalse(self.app.measuring.locked())

    def test_cross_site_is_refused_before_it_runs(self):
        self.assertEqual(self.post({"project": "foo"}, {"Sec-Fetch-Site": "cross-site"})[0], 403)
        self.assertEqual(self.post({"project": "foo"}, {"Origin": "https://evil.example"})[0], 403)
        self.assertIsNone(self.ran())


if __name__ == "__main__":
    unittest.main()
