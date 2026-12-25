"""The queue of files to read, kept in the `documents` table so every server process shares it.

`work_after` is the whole queue: a worker may take the file once that time has passed. Taking it
moves the time forward (a lease), and the worker keeps moving it while it works. A worker that
dies stops doing so, and another takes the file over. Null means there is nothing to do.
"""

import asyncio
import logging

from sqlalchemy import text

from app.db import engine
from app.rag.ingest import ingest_document
from app.users import acting_as

log = logging.getLogger(__name__)

WORKERS = 2  # files read at once per server process; ten videos together would crowd the CPU
LEASE = 120.0  # seconds; a dead worker's file waits this long
POLL = 1.0
MAX_ATTEMPTS = 3  # a file that takes the server down with it must not do so forever

# SKIP LOCKED: two workers asking at the same moment get two different files
_TAKE = text("""
    UPDATE documents
    SET work_after = now() + make_interval(secs => :lease), attempts = attempts + 1
    WHERE id = (
        SELECT id FROM documents WHERE work_after <= now()
        ORDER BY work_after LIMIT 1 FOR UPDATE SKIP LOCKED
    )
    RETURNING id, user_id, attempts
""")
_KEEP = text(
    "UPDATE documents SET work_after = now() + make_interval(secs => :lease) WHERE id = :id"
)
_DONE = text("UPDATE documents SET work_after = NULL WHERE id = :id")
_GIVE_BACK = text("UPDATE documents SET work_after = now(), attempts = attempts - 1 WHERE id = :id")
_GIVE_UP = text("""
    UPDATE documents SET work_after = NULL, status = 'failed',
        error = 'Reading this file stopped the app several times. Try another version of it.'
    WHERE id = :id
""")


async def _run(sql, **values):
    # plain SQL on purpose: the queue serves everyone, while the ORM shows one user's rows
    async with engine.begin() as db:
        return await db.execute(sql, values)


async def _keep_lease(document_id) -> None:
    while True:
        await asyncio.sleep(LEASE / 4)
        await _run(_KEEP, id=document_id, lease=LEASE)


async def work_once() -> bool:
    """Read one waiting file, as the person who added it. False when nothing is waiting."""
    job = (await _run(_TAKE, lease=LEASE)).first()
    if job is None:
        return False
    if job.attempts > MAX_ATTEMPTS:
        await _run(_GIVE_UP, id=job.id)
        return True
    lease = asyncio.create_task(_keep_lease(job.id))
    try:
        with acting_as(job.user_id):  # never as the owner: only the owner may read local addresses
            await ingest_document(job.id)
    except asyncio.CancelledError:  # the server is stopping: the next one may start at once
        await _run(_GIVE_BACK, id=job.id)
        raise
    finally:
        lease.cancel()
    await _run(_DONE, id=job.id)
    return True


async def worker() -> None:
    """Run for the life of the server."""
    while True:
        try:
            if await work_once():
                continue
        except Exception:  # noqa: BLE001 - one bad moment must not end the queue
            log.exception("the file queue failed")
        await asyncio.sleep(POLL)
