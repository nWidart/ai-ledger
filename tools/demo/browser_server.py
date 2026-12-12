"""Serve one temporary synthetic store for the Playwright workers."""
import os
import runpy
import shutil
import socket
import subprocess
import sys
import tempfile
from http.server import ThreadingHTTPServer
from pathlib import Path

HERE = Path(__file__).resolve().parent
if not (HERE / "../../src/ai_ledger/web/index.html").is_file():
    sys.exit("Build the dashboard first with npm --prefix web run build from the repository root.")

# Both scripts keep the store, settings and transcript roots beside themselves.
with tempfile.TemporaryDirectory(prefix="ai-ledger-browser-") as directory:
    for script in ("seed.py", "serve.py"):
        shutil.copy(HERE / script, directory)
    subprocess.run([sys.executable, "seed.py"], cwd=directory, check=True)
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        os.environ["DEMO_PORT"] = str(sock.getsockname()[1])
    # Each worker can open several connections at once for script chunks and API requests.
    ThreadingHTTPServer.request_queue_size = 128
    runpy.run_path(os.path.join(directory, "serve.py"))
