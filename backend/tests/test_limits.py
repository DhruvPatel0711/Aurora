"""One person cannot use up the model quota everyone shares."""

import asyncio
import json
import uuid

import httpx
import pytest
from sqlalchemy import text
from test_users import socket

from app import cards, chat, limits, voice
from app.config import settings
from app.db import engine
from app.main import app
from app.users import acting_as, current_id

MINE = "DELETE FROM model_use USING users u WHERE u.id = user_id AND username LIKE 'zz-test%'"


@pytest.fixture(autouse=True)
async def three_an_hour(monkeypatch):
    monkeypatch.setattr(settings, "questions_per_hour", 3)
    async with engine.begin() as db:
        await db.execute(text(MINE))
    yield
    async with engine.begin() as db:
        await db.execute(text(MINE))


async def test_requests_at_the_same_moment_cannot_pass_the_limit():
    answers = await asyncio.gather(*(limits.wait_needed() for _ in range(8)))
    assert answers.count(None) == 3
    assert "Try again in 60 minutes." in next(a for a in answers if a)


async def test_the_count_is_per_person_and_old_requests_leave_it():
    for _ in range(3):
        assert await limits.wait_needed() is None
    assert await limits.wait_needed()
    other = uuid.uuid4()
    async with engine.begin() as db:
        await db.execute(
            text("INSERT INTO users (id, username) VALUES (:i, 'zz-test-other')"), {"i": other}
        )
    with acting_as(other):
        assert await limits.wait_needed() is None
    async with engine.begin() as db:
        await db.execute(
            text("UPDATE model_use SET at = at - interval '61 minutes' WHERE user_id = :u"),
            {"u": current_id()},
        )
    assert await limits.wait_needed() is None


async def test_a_question_over_the_limit_is_refused_and_not_saved(monkeypatch):
    async def never(*args, **kwargs):
        raise AssertionError("the question was answered")

    monkeypatch.setattr(chat, "_answer", never)
    for _ in range(3):
        await limits.wait_needed()
    async with socket() as (say, hear):
        assert (await hear())["type"] == "websocket.accept"
        await say({"type": "user_message", "content": "one more"})
        assert "Try again in" in json.loads((await hear())["text"])["message"]


async def test_every_route_that_calls_a_model_is_counted(monkeypatch):
    async def never(*args, **kwargs):
        raise AssertionError("a model was called")

    monkeypatch.setattr(settings, "groq_api_key", "x")
    monkeypatch.setattr(voice, "transcribe", never)
    monkeypatch.setattr(cards, "complete_structured", never)
    monkeypatch.setattr(cards.assessor, "grade_answer", never)
    for _ in range(3):
        await limits.wait_needed()
    short = {"question": "q", "key_points": ["k"], "answer": "a", "topic": "t"}
    one = {k: short[k] for k in ("question", "key_points", "answer")}
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://t") as c:
        for r in (
            await c.post("/api/cards/grade-short", json=short),
            await c.post("/api/cards/grade-set", json={"topic": "t", "answers": [one]}),
            await c.post("/api/transcribe", files={"file": ("a.webm", b"x", "audio/webm")}),
            await c.post("/api/documents", files={"file": ("a.png", b"x", "image/png")}),
        ):
            assert r.status_code == 429, r.text
        # reading a text file calls no model
        text_file = await c.post("/api/documents", files={"file": ("a.txt", b"x", "text/plain")})
        assert text_file.status_code == 201
        await c.delete(f"/api/documents/{text_file.json()['id']}")
