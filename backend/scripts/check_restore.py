"""Prove that a backup can be restored, without touching the real database.

    uv run python scripts/check_restore.py [backups/FILE.dump]     # from backend/; default: newest

It makes an empty, separate Postgres server in a temporary folder, restores the dump into it,
runs one search of each kind, counts every table beside the real one, checks that every uploaded
file is in the zip beside the dump, and deletes it all.
"""

import secrets
import shutil
import socket
import subprocess
import sys
import tempfile
import zipfile
from collections.abc import Generator
from contextlib import contextmanager
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))  # run from anywhere

import psycopg
from psycopg import sql

from app.backup import DIR, files_of
from app.config import settings


def tool(name: str) -> str:
    path = shutil.which(name) or shutil.which(name, path=str(Path(shutil.which("pg_dump")).parent))
    if path is None:
        sys.exit(f"{name} was not found beside pg_dump.")
    return path


@contextmanager
def spare_server() -> Generator[str]:
    """A throwaway server on this computer only; yields its superuser address without a database."""
    folder = Path(tempfile.mkdtemp(prefix="aurora-restore-"))
    data, password = folder / "data", secrets.token_hex(16)
    (folder / "pw").write_text(password)
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        port = s.getsockname()[1]
    try:
        subprocess.run(
            [tool("initdb"), "-D", data, "-U", "postgres", "-A", "scram-sha-256", "-E", "UTF8",
             "--locale=C", f"--pwfile={folder / 'pw'}"],
            check=True, stdout=subprocess.DEVNULL,
        )  # fmt: skip
        options = f"-p {port} -c listen_addresses=127.0.0.1 -c shared_buffers=32MB"
        if sys.platform != "win32":
            options += f" -k {folder}"
        subprocess.run(
            [tool("pg_ctl"), "-D", data, "-l", folder / "log", "-w", "-o", options, "start"],
            check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
        )  # fmt: skip
        try:
            yield f"postgresql://postgres:{password}@127.0.0.1:{port}"
        finally:
            subprocess.run(
                [tool("pg_ctl"), "-D", data, "-m", "immediate", "-w", "stop"],
                stdout=subprocess.DEVNULL,
            )
    finally:
        shutil.rmtree(folder, ignore_errors=True)  # it holds a copy of everyone's data
        if folder.exists():
            print(f"Could not delete {folder}. It holds a copy of the data: delete it by hand.")


def counts(address: str) -> dict[str, int]:
    with psycopg.connect(address) as db:
        tables = db.execute("SELECT tablename FROM pg_tables WHERE schemaname = 'public'")
        names = [r[0] for r in tables]
        return {
            n: db.execute(sql.SQL("SELECT count(*) FROM {}").format(sql.Identifier(n))).fetchone()[
                0
            ]
            for n in sorted(names)
        }


def main(dump: Path) -> None:
    print(f"Restoring {dump.name} into a separate, temporary server...")
    with spare_server() as server:
        with psycopg.connect(f"{server}/postgres", autocommit=True) as db:
            db.execute("CREATE DATABASE tutor")
        done = subprocess.run(
            [tool("pg_restore"), "--no-owner", "--no-privileges", "--exit-on-error",
             "-d", f"{server}/tutor", dump],
            capture_output=True, text=True,
        )  # fmt: skip
        if done.returncode:
            sys.exit(f"FAILED: {done.stderr[:500]}")
        with psycopg.connect(f"{server}/tutor") as db:
            one = "(SELECT embedding FROM chunks LIMIT 1)"
            db.execute(f"SELECT id FROM chunks ORDER BY embedding <=> {one} LIMIT 3").fetchall()
            db.execute("SELECT id FROM chunks WHERE tsv @@ to_tsquery('english', 'net')").fetchall()
            version = db.execute("SELECT version_num FROM alembic_version").fetchone()[0]
            uploads = [
                f"uploads/{Path(r[0]).parent.name}/{Path(r[0]).name}"
                for r in db.execute(
                    "SELECT stored_path FROM documents WHERE stored_path IS NOT NULL"
                )
            ]
        restored = counts(f"{server}/tutor")
    real = counts(settings.database_url.replace("+asyncpg", ""))
    print(f"{'table':<24}{'restored':>9}{'now':>9}")
    for name in sorted(restored | real):
        print(f"{name:<24}{restored.get(name, '-'):>9}{real.get(name, '-'):>9}")
    print(f"OK: restored at version {version}, and both kinds of search ran.")
    print("Rows written since the dump explain a difference.")
    if not files_of(dump).exists():
        print("This dump has no zip with the uploaded files (it is from before 26 December 2026).")
        return
    with zipfile.ZipFile(files_of(dump)) as z:
        if broken := z.testzip():
            sys.exit(f"FAILED: {broken} in the zip is damaged.")
        missing = sorted(set(uploads) - set(z.namelist()))
    print(f"Uploaded files: {len(uploads) - len(missing)} of {len(uploads)} are in the zip.")
    if missing:
        sys.exit("Missing from the zip: " + ", ".join(missing[:10]))


if __name__ == "__main__":
    dumps = sorted(DIR.glob("tutor-2*.dump"), key=lambda p: p.stat().st_mtime)
    if len(sys.argv) < 2 and not dumps:
        sys.exit("There is no backup yet.")
    main(Path(sys.argv[1]) if len(sys.argv) > 1 else dumps[-1])
