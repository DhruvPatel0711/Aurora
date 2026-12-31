"""Run the backend tests on empty, throwaway databases: the real one can be off and stays as it is.

    uv run python scripts/spare_tests.py [pytest arguments]     # from backend/

Without arguments it runs every test file, in three parts beside each other to save time.
"""

import os
import subprocess
import sys
import tempfile
from pathlib import Path

# never the real database: this wins over .env, also in every program started below
os.environ["DATABASE_URL"] = "postgresql+asyncpg://none@127.0.0.1:1/none"
os.environ["DATABASE_OWNER_URL"] = ""

import psycopg
from check_restore import spare_server

BACKEND = Path(__file__).resolve().parents[1]
PARTS = 3


def main(wanted: list[str]) -> int:
    files = sorted((BACKEND / "tests").glob("test_*.py"), key=lambda f: -f.stat().st_size)
    parts = [wanted] if wanted else [["-q", *map(str, files[i::PARTS])] for i in range(PARTS)]
    with spare_server() as server, tempfile.TemporaryDirectory() as logs:

        def env(i: int) -> dict[str, str]:
            url = server.replace("postgresql", "postgresql+asyncpg", 1)
            return {**os.environ, "DATABASE_URL": f"{url}/part{i}"}

        python = [sys.executable, "-m"]
        with psycopg.connect(f"{server}/postgres", autocommit=True) as db:
            db.execute("CREATE DATABASE part0")
            upgrade = [*python, "alembic", "upgrade", "head"]
            subprocess.run(upgrade, cwd=BACKEND, env=env(0), check=True, stderr=subprocess.DEVNULL)
            for i in range(1, len(parts)):  # each part cleans up after itself, so none is shared
                db.execute(f"CREATE DATABASE part{i} TEMPLATE part0")
        running = []
        for i, part in enumerate(parts):
            out = open(Path(logs) / f"{i}.txt", "w+", encoding="utf-8")
            test = [*python, "pytest", *part]
            running.append(
                (subprocess.Popen(test, cwd=BACKEND, env=env(i), stdout=out, stderr=out), out)
            )
        codes = []
        for process, out in running:
            codes.append(process.wait())
            out.seek(0)
            print(out.read())
            out.close()
    return max(codes, key=abs)


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
