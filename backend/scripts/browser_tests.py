"""Run the browser tests beside a running Aurora: own backend, own empty database, free ports.

    uv run python scripts/browser_tests.py [playwright arguments]     # from backend/

Needs Postgres's programs, Node, Edge, and Ollama for the test that uploads a file.
"""

import os
import shutil
import socket
import subprocess
import sys
import tempfile
import time
import urllib.request
from pathlib import Path

# never the real database: this wins over .env, also in every program started below
os.environ["DATABASE_URL"] = "postgresql+asyncpg://none@127.0.0.1:1/none"
os.environ["DATABASE_OWNER_URL"] = ""

from check_restore import spare_server
from limit_db_user import limit
from sqlalchemy import make_url

BACKEND = Path(__file__).resolve().parents[1]
FRONTEND = BACKEND.parent / "frontend"
# No daily backup: it would put a dump of the empty database among the real ones.
SERVER = """
import asyncio, sys, uvicorn
from app import main
async def nothing(): pass
main.daily_backups = nothing
config = uvicorn.Config(main.app, host="127.0.0.1", port=int(sys.argv[1]), log_level="warning")
asyncio.SelectorEventLoop().run_until_complete(uvicorn.Server(config).serve())
"""


def free_ports(n: int) -> list[str]:
    held = [socket.create_server(("127.0.0.1", 0)) for _ in range(n)]
    ports = [str(s.getsockname()[1]) for s in held]
    for s in held:
        s.close()
    return ports


def wait_until_up(server: subprocess.Popen, port: str) -> None:
    for _ in range(90):
        if server.poll() is not None:
            break
        try:
            urllib.request.urlopen(f"http://127.0.0.1:{port}/health", timeout=2)
            return
        except OSError:
            time.sleep(1)
    # without a backend many tests skip themselves, which would look like a pass
    sys.exit("The backend did not start.")


def main() -> int:
    npm, npx = shutil.which("npm"), shutil.which("npx")
    if npm is None or npx is None:
        sys.exit("Node was not found.")
    # beside the database's setup, which does not need them
    builds = [
        subprocess.Popen([npm, "run", script], cwd=FRONTEND)
        for script in ("build:validator", "build:share")
    ]
    api, web = free_ports(2)
    with spare_server() as address, tempfile.TemporaryDirectory() as made:
        url = address.replace("postgresql", "postgresql+asyncpg", 1) + "/postgres"
        env = {
            **os.environ,
            "DATABASE_URL": url,
            "OWN_KEYS_FILE": str(Path(made) / "own-keys.key"),  # never the real one
            "AURORA_PYTHON": sys.executable,
            "AURORA_API_PORT": api,
            "AURORA_WEB_PORT": web,
        }
        subprocess.run(
            [sys.executable, "-m", "alembic", "upgrade", "head"], cwd=BACKEND, env=env, check=True
        )
        # like the real app: a user that cannot change or drop tables
        env["DATABASE_URL"] = limit("postgres", str(make_url(url).password), url)
        if any([build.wait() for build in builds]):  # a list, so that it waits for both
            sys.exit("The frontend's parts for the backend could not be built.")
        server = subprocess.Popen([sys.executable, "-c", SERVER, api], cwd=BACKEND, env=env)
        try:
            wait_until_up(server, api)
            tests = [npx, "playwright", "test", *sys.argv[1:]]
            return subprocess.run(tests, cwd=FRONTEND, env=env).returncode
        finally:
            server.terminate()
            server.wait()


if __name__ == "__main__":
    sys.exit(main())
