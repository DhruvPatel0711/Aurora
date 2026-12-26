"""Aurora's benchmarks, on throwaway data: a temporary Postgres server, never the real one.

Run from backend/ (add `--repo PATH` before the command to measure another checkout):

    uv run python ../scripts/bench/bench.py api            # main endpoints, and saving a board
    uv run python ../scripts/bench/bench.py login          # log in with a password
    uv run python ../scripts/bench/bench.py start          # start the backend until /health answers
    uv run python ../scripts/bench/bench.py page           # the built app in Edge: load, type, stream
    uv run python ../scripts/bench/bench.py page --dev     # the same through `npm run dev`
    uv run python ../scripts/bench/bench.py with-db pytest -q  # a Python module, on an empty database

No model is ever called: the measured server gets no API keys. Each number is the median of five
runs after one warm-up run; the spread is the lowest and highest run.
"""

import argparse
import os
import secrets
import shutil
import socket
import statistics
import subprocess
import sys
import tempfile
import time
from contextlib import contextmanager
from pathlib import Path
from urllib.parse import urlsplit

import httpx
import psycopg
import seed

HERE = Path(__file__).resolve().parent
RUNS = 5


def pg_tool(name: str) -> str:
    path = shutil.which(name)
    if path is None:
        sys.exit(f"{name} is not on PATH (it comes with PostgreSQL).")
    return path


def free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


@contextmanager
def postgres():
    """A temporary server with PostgreSQL's default settings; yields its address without a database."""
    folder = Path(tempfile.mkdtemp(prefix="aurora-bench-"))
    data, password, port = folder / "data", secrets.token_hex(16), free_port()
    (folder / "pw").write_text(password)
    try:
        subprocess.run(
            [pg_tool("initdb"), "-D", data, "-U", "postgres", "-A", "scram-sha-256", "-E", "UTF8",
             "--locale=C", f"--pwfile={folder / 'pw'}"],
            check=True, stdout=subprocess.DEVNULL,
        )  # fmt: skip
        options = f"-p {port} -c listen_addresses=127.0.0.1"
        if sys.platform != "win32":
            options += f" -k {folder}"
        subprocess.run(
            [pg_tool("pg_ctl"), "-D", data, "-l", folder / "log", "-w", "-o", options, "start"],
            check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
        )  # fmt: skip
        try:
            yield f"postgresql://postgres:{password}@127.0.0.1:{port}"
        finally:
            subprocess.run(
                [pg_tool("pg_ctl"), "-D", data, "-m", "immediate", "-w", "stop"],
                stdout=subprocess.DEVNULL,
            )
    finally:
        shutil.rmtree(folder, ignore_errors=True)


def environment(address: str) -> dict[str, str]:
    url = address.replace("postgresql://", "postgresql+asyncpg://")
    return {
        **os.environ,
        "DATABASE_URL": url,
        "DATABASE_OWNER_URL": "",
        "PYTHONIOENCODING": "utf-8",
    }


def new_database(server: str, name: str, repo: Path, size: str | None = None) -> str:
    with psycopg.connect(f"{server}/postgres", autocommit=True) as db:
        db.execute(f"CREATE DATABASE {name}")
    address = f"{server}/{name}"
    subprocess.run(
        [sys.executable, "-m", "alembic", "upgrade", "head"],
        cwd=repo / "backend", env=environment(address), check=True, capture_output=True,
    )  # fmt: skip
    if size:
        seed.fill(address, size, repo)
    return address


@contextmanager
def backend(address: str, repo: Path, port: int | None = None):
    """The real app behind serve.py, which keeps it away from the real backups and any model."""
    port = port or free_port()
    env = environment(address) | {
        "GROQ_API_KEY": "", "GEMINI_API_KEY": "", "OLLAMA_BASE_URL": "http://127.0.0.1:9",
    }  # fmt: skip
    with tempfile.TemporaryFile() as log:
        proc = subprocess.Popen(
            [sys.executable, HERE / "serve.py", str(port)],
            cwd=repo / "backend", env=env, stdout=log, stderr=log,
        )  # fmt: skip
        try:
            url = f"http://127.0.0.1:{port}"
            wait_for(f"{url}/health", proc, log)
            yield url
        finally:
            proc.terminate()
            proc.wait()


def wait_for(url: str, proc: subprocess.Popen, log=None) -> None:
    address = urlsplit(url)
    for _ in range(2_000):
        if proc.poll() is not None:
            if log:
                log.seek(0)
                print(log.read().decode(errors="replace")[-3000:])
            sys.exit(f"The server for {url} stopped.")
        try:  # Windows retries a refused connection for two seconds: ask the port first
            with socket.create_connection((address.hostname, address.port), timeout=0.05):
                pass
            if httpx.get(url, timeout=5).is_success:
                return
        except (OSError, httpx.TransportError):
            pass
        time.sleep(0.005)
    sys.exit(f"{url} did not answer.")


def show(name: str, runs: list[float], unit: str = "ms", extra: str = "") -> None:
    mid = statistics.median(runs)
    print(
        f"| {name} | {mid:.1f} {unit} | {min(runs):.1f} to {max(runs):.1f} | {extra} |", flush=True
    )


# ---- the benchmarks -------------------------------------------------------------------------


def api(repo: Path) -> None:
    print("| Operation | Median | Spread | Notes |\n|---|---|---|---|")
    with postgres() as server:
        for size in seed.SIZES:
            address = new_database(server, f"bench_{size}", repo, size)
            with (
                backend(address, repo) as url,
                httpx.Client(
                    base_url=url, cookies={"aurora_session": seed.TOKEN}, timeout=60
                ) as http,
            ):
                _reads(http, size)
                _saves(http, size)


def _reads(http: httpx.Client, size: str) -> None:
    for path in (
        "/api/auth/me",
        "/api/conversations",
        f"/api/conversations/{seed.LONG_CHAT}/messages",
        "/api/boards",
        "/api/scenes",
        "/api/library",
        "/api/review/due",
        "/api/profile",
    ):
        p50, p95, r = [], [], None
        for run in range(RUNS + 1):
            times = []
            for _ in range(30):
                t = time.perf_counter()
                r = http.get(path)
                times.append((time.perf_counter() - t) * 1000)
                r.raise_for_status()
            if run:
                p50.append(statistics.median(times))
                p95.append(sorted(times)[int(len(times) * 0.95)])
        notes = f"{r.headers['x-bench-queries']} queries, {float(r.headers['x-bench-sql-ms']):.1f} ms in SQL, {len(r.content) / 1024:.1f} KB"
        name = f"{size}: GET {path.replace(seed.LONG_CHAT, '{long chat}')}"
        show(f"{name} p50", p50, extra=notes)
        show(f"{name} p95", p95)


def _saves(http: httpx.Client, size: str) -> None:
    """Save a board whose 0, 1 or 4 scenes changed since the last save."""
    path = f"/api/boards/{seed.BIG_BOARD}"
    board = http.get(path).json()
    for changed in (0, 1, 4):
        runs = []
        for run in range(RUNS + 1):
            times = []
            for i in range(4):
                scenes = [b for b in board["doc"]["blocks"] if b["type"] == "scene"]
                for b in scenes[:changed]:
                    b["data"]["scene"]["metadata"]["title"] = f"Bench {changed} {run} {i}"
                board["doc"]["view"]["x"] = run * 10 + i
                t = time.perf_counter()
                r = http.put(path, json={"version": board["version"], "doc": board["doc"]})
                times.append((time.perf_counter() - t) * 1000)
                r.raise_for_status()
                board = r.json()
            if run:
                runs.append(statistics.median(times))
        show(
            f"{size}: PUT /api/boards/{{id}}, {changed} scenes changed",
            runs,
            extra=f"{r.headers['x-bench-queries']} queries",
        )


def login(repo: Path) -> None:
    print("| Operation | Median | Spread | Notes |\n|---|---|---|---|")
    who = {"username": "bench-login", "password": secrets.token_hex(8)}
    with postgres() as server:
        address = new_database(server, "bench", repo, "now")
        with backend(address, repo) as url, httpx.Client(base_url=url, timeout=60) as http:
            http.post("/api/auth/signup", json=who).raise_for_status()
            runs = []
            for run in range(RUNS + 1):
                times = []
                for _ in range(3):
                    t = time.perf_counter()
                    http.post("/api/auth/login", json=who).raise_for_status()
                    times.append((time.perf_counter() - t) * 1000)
                if run:
                    runs.append(statistics.median(times))
            show("POST /api/auth/login", runs)


def start(repo: Path) -> None:
    print("| Operation | Median | Spread | Notes |\n|---|---|---|---|")
    with postgres() as server:
        address = new_database(server, "bench", repo)
        runs = []
        for run in range(RUNS + 1):
            t = time.perf_counter()
            with backend(address, repo):
                took = time.perf_counter() - t
            if run:
                runs.append(took)
        show("start the backend", runs, "s", "voice model and daily backup left out")


def page(repo: Path, dev: bool) -> None:
    front = repo / "frontend"
    vite = [shutil.which("node"), front / "node_modules/vite/bin/vite.js"]
    port = 5173 if dev else 4173
    if not dev:
        subprocess.run([*vite, "build"], cwd=front, check=True, capture_output=True)
        vite.append("preview")
    with postgres() as server:
        address = new_database(server, "bench", repo, "later")
        # the frontend's proxy always looks for the backend on port 8000
        with backend(address, repo, 8000), tempfile.TemporaryFile() as log:
            proc = subprocess.Popen(
                [*vite, "--port", str(port), "--strictPort"], cwd=front, stdout=log, stderr=log
            )
            try:
                wait_for(f"http://localhost:{port}/", proc, log)
                subprocess.run(
                    [shutil.which("node"), HERE / "page.mjs", front, f"http://localhost:{port}",
                     seed.TOKEN, seed.SHORT_CHAT, seed.LONG_CHAT, str(RUNS)],
                    check=True,
                )  # fmt: skip
            finally:
                proc.terminate()
                proc.wait()


def with_db(repo: Path, command: list[str]) -> int:
    with postgres() as server:
        address = new_database(server, "tutor", repo)
        return subprocess.run(
            [sys.executable, "-m", *command], cwd=repo / "backend", env=environment(address)
        ).returncode


if __name__ == "__main__":
    cli = argparse.ArgumentParser()
    cli.add_argument("--repo", type=Path, default=HERE.parents[1])
    todo = cli.add_subparsers(dest="todo", required=True)
    todo.add_parser("api")
    todo.add_parser("login")
    todo.add_parser("start")
    todo.add_parser("page").add_argument("--dev", action="store_true")
    todo.add_parser("with-db").add_argument("command", nargs=argparse.REMAINDER)
    args = cli.parse_args()
    repo = args.repo.resolve()
    if args.todo == "with-db":
        sys.exit(with_db(repo, args.command))
    elif args.todo == "page":
        page(repo, args.dev)
    else:
        {"api": api, "login": login, "start": start}[args.todo](repo)
