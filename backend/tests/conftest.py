import asyncio
import sys
import uuid
from contextvars import ContextVar

# psycopg (used by the LangGraph checkpointer) cannot run on Windows' default Proactor loop.
if sys.platform == "win32":
    asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy())


import psycopg  # noqa: E402
import pytest  # noqa: E402

TEST_USER = uuid.uuid4()


@pytest.fixture(scope="session", autouse=True)
def _a_user_for_the_tests():
    """Tests share the real database, so they work as a user of their own. Deleting that user at
    the end also deletes whatever a test left behind."""
    from app import users
    from app.config import settings

    users._user = ContextVar("user", default=TEST_USER)
    dsn = settings.database_url.replace("postgresql+asyncpg://", "postgresql://")
    with psycopg.connect(dsn, autocommit=True) as db:
        db.execute("DELETE FROM users WHERE username LIKE 'zz-test%'")
        db.execute("INSERT INTO users (id, username) VALUES (%s, 'zz-test')", (TEST_USER,))
        yield
        db.execute("DELETE FROM users WHERE username LIKE 'zz-test%'")


@pytest.fixture(autouse=True)
def _made_up_keys_use_a_file_of_their_own(monkeypatch, tmp_path):
    from app.config import settings

    monkeypatch.setattr(settings, "own_keys_file", str(tmp_path / "own-keys.key"))


@pytest.fixture(autouse=True)
def _signed_in(monkeypatch, request):
    """Every request is the test user's. Tests of the login itself are marked `real_login`."""
    from app import auth, chat

    if request.node.get_closest_marker("real_login"):
        return

    async def test_user(conn):
        return TEST_USER

    monkeypatch.setattr(auth, "session_user", test_user)
    monkeypatch.setattr(chat, "session_user", test_user)


@pytest.fixture(autouse=True)
def _tools_do_not_touch_the_real_scene_library(monkeypatch):
    """Tool tests must neither reuse nor add to the learner's real saved visuals."""
    import types

    from app.agent import tools

    async def none(*args, **kwargs):
        return None

    monkeypatch.setattr(tools, "scene_library", types.SimpleNamespace(find=none, remember=none))


@pytest.fixture(autouse=True)
def _fake_calls_do_not_spend_the_real_minute_budget(monkeypatch):
    """Tests fake hundreds of Groq calls; counting them would make later tests wait a minute."""
    from app import llm
    from app.config import settings

    monkeypatch.setattr(llm, "budget_for", lambda route: None)
    monkeypatch.setattr(llm, "_resting", {})  # a provider that failed in one test is back
    monkeypatch.setattr(settings, "questions_per_hour", 0)


@pytest.fixture
def read_file():
    """Do a worker's job for one uploaded file. It is put first in the queue, so a file that a
    learner is waiting for is never taken by a test."""
    from sqlalchemy import text

    from app.db import engine
    from app.rag import jobs

    async def read(document_id):
        async with engine.begin() as db:
            await db.execute(
                text("UPDATE documents SET work_after = 'epoch' WHERE id = :id"),
                {"id": str(document_id)},
            )
        assert await jobs.work_once()

    return read
