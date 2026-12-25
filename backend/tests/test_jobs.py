"""The queue of files to read, shared by every server process."""

import asyncio
import uuid

import pytest
from sqlalchemy import text

from app.db import Session, engine
from app.models import Document
from app.rag import jobs
from app.users import current_id


@pytest.fixture
async def waiting():
    """Two files at the very front of the queue."""
    ids = [uuid.uuid4(), uuid.uuid4()]
    async with Session() as db:
        db.add_all(Document(id=i, kind="text", title="zz", source="zz") for i in ids)
        await db.commit()
    await change(ids, "work_after = 'epoch'")
    yield ids
    await change(ids, "work_after = NULL")


async def change(ids, values):
    async with engine.begin() as db:
        await db.execute(
            text(f"UPDATE documents SET {values} WHERE id = ANY(:ids)"),
            {"ids": ids},
        )


async def row(document_id):
    async with Session() as db:
        return await db.get(Document, document_id, populate_existing=True)


async def test_two_workers_take_two_different_files_as_their_owner(waiting, monkeypatch):
    seen = []

    async def ingest(document_id):
        seen.append((document_id, current_id()))
        await asyncio.sleep(0.2)

    monkeypatch.setattr(jobs, "ingest_document", ingest)
    me = current_id()
    await asyncio.gather(jobs.work_once(), jobs.work_once())
    assert sorted(seen) == sorted((i, me) for i in waiting)
    assert [(await row(i)).work_after for i in waiting] == [None, None]


async def test_a_file_whose_worker_died_is_taken_over_once_its_lease_ends(waiting, monkeypatch):
    first, second = waiting
    await change([second], "work_after = NULL")
    held = await jobs._run(jobs._TAKE, lease=0.5)  # this worker takes it, then dies
    assert held.one().id == first
    seen = []

    async def ingest(document_id):
        seen.append(document_id)

    monkeypatch.setattr(jobs, "ingest_document", ingest)
    async with engine.connect() as db:
        due = text("SELECT count(*) FROM documents WHERE id = :id AND work_after <= now()")
        assert await db.scalar(due, {"id": str(first)}) == 0  # nobody may take it yet
    await asyncio.sleep(0.6)
    await jobs.work_once()
    assert seen == [first] and (await row(first)).attempts == 2


async def test_stopping_the_server_hands_the_file_back(waiting, monkeypatch):
    first, second = waiting
    await change([second], "work_after = NULL")
    started = asyncio.Event()

    async def ingest(document_id):
        started.set()
        await asyncio.sleep(60)

    monkeypatch.setattr(jobs, "ingest_document", ingest)
    work = asyncio.create_task(jobs.work_once())
    await started.wait()
    work.cancel()
    await asyncio.gather(work, return_exceptions=True)
    doc = await row(first)
    assert doc.work_after is not None and doc.attempts == 0 and doc.status == "processing"


async def test_a_file_that_keeps_stopping_the_server_is_given_up(waiting, monkeypatch):
    first, second = waiting
    await change([second], "work_after = NULL")
    await change([first], f"attempts = {jobs.MAX_ATTEMPTS}")

    async def ingest(document_id):
        raise AssertionError("must not be read again")

    monkeypatch.setattr(jobs, "ingest_document", ingest)
    await jobs.work_once()
    doc = await row(first)
    assert doc.status == "failed" and doc.work_after is None and "several times" in doc.error
