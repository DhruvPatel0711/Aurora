"""A daily copy of the database, taken by the app itself while it runs.

`pg_dump` writes a compressed dump to `backups/` (git-ignored) when the newest one is more than
a day old, with the uploaded and exported files in a zip of the same name; the seven newest are
kept. Restore with `pg_restore --clean --if-exists -d tutor backups/<name>.dump`, then unpack
`backups/<name>-files.zip` into `data/`.
"""

import asyncio
import logging
import os
import shutil
import subprocess
import time
import zipfile
from datetime import datetime
from pathlib import Path
from urllib.parse import unquote, urlparse

from sqlalchemy import func, select

from app.config import ROOT, settings
from app.db import engine

log = logging.getLogger(__name__)
DIR = ROOT / "backups"
DATA = ROOT / "data"
FILES = ("uploads", "exports")  # the folders of DATA that hold people's files
KEEP = 7
DAY = 24 * 3600


def _dumps():
    return sorted(DIR.glob("tutor-2*.dump"), key=lambda p: p.stat().st_mtime)  # daily ones only


def files_of(dump: Path) -> Path:
    """The zip that belongs to a dump."""
    return dump.with_name(f"{dump.stem}-files.zip")


def _zip_files(target: Path) -> None:
    part = target.with_suffix(".part")  # a half-written zip must never look like a backup
    try:
        with zipfile.ZipFile(part, "w", zipfile.ZIP_DEFLATED) as z:
            for folder in FILES:
                for path in (DATA / folder).rglob("*"):
                    try:
                        if path.is_file():
                            z.write(path, path.relative_to(DATA))
                    except FileNotFoundError:
                        pass  # deleted by its owner a moment ago
        part.replace(target)
    finally:
        part.unlink(missing_ok=True)


async def backup_once(force: bool = False) -> str | None:
    """A dump when the newest is over a day old (or now, with `force`); returns its name or None."""
    pg_dump = shutil.which("pg_dump")
    if pg_dump is None:
        log.warning("pg_dump is not on PATH; no daily backup")
        return None
    DIR.mkdir(exist_ok=True)
    existing = _dumps()
    if not force and existing and time.time() - existing[-1].stat().st_mtime < DAY:
        return None
    url = urlparse(settings.database_url.replace("+asyncpg", ""))
    target = DIR / f"tutor-{datetime.now():%Y%m%d-%H%M}.dump"
    # a thread: the event loop psycopg needs on Windows cannot start programs itself
    command = [
        pg_dump, "-Fc", "-h", url.hostname or "127.0.0.1", "-p", str(url.port or 5432),
        "-U", unquote(url.username or ""), "-d", url.path.lstrip("/"), "-f", str(target),
    ]  # fmt: skip
    env = {**os.environ, "PGPASSWORD": unquote(url.password or "")}
    proc = await asyncio.to_thread(subprocess.run, command, env=env, capture_output=True)
    if proc.returncode != 0:
        target.unlink(missing_ok=True)
        log.warning("daily backup failed: %s", proc.stderr.decode(errors="replace")[:300])
        return None
    try:  # after the dump, so every file the dump knows about is in the zip
        await asyncio.to_thread(_zip_files, files_of(target))
    except OSError:  # the dump is still worth keeping
        log.exception("the files could not be backed up")
    for old in _dumps()[:-KEEP]:
        old.unlink(missing_ok=True)
        files_of(old).unlink(missing_ok=True)
    log.info("daily backup written", extra={"file": target.name})
    return target.name


async def daily_backups() -> None:
    """Run for the life of the server: check now, then every hour."""
    while True:
        try:
            async with engine.connect() as db:  # with several server processes, one makes it
                lock = func.hashtext("daily backup")
                if await db.scalar(select(func.pg_try_advisory_lock(lock))):
                    try:
                        await backup_once()
                    finally:
                        await db.scalar(select(func.pg_advisory_unlock(lock)))
        except Exception:  # noqa: BLE001 - a failed backup must never stop the app
            log.exception("daily backup failed")
        await asyncio.sleep(3600)
