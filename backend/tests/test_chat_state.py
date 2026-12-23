"""Pins, new-answer marks and ratings: what the chat list and the Tutor get to know."""

import types
import uuid

import httpx
import pytest
from starlette.websockets import WebSocketDisconnect, WebSocketState

from app import chat, memory
from app.db import Session
from app.main import app
from app.models import Conversation, Message


@pytest.fixture
async def client():
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://t") as c:
        yield c


@pytest.fixture
async def talk():
    """A chat with one question in it, removed afterwards."""
    async with Session() as db:
        conv = Conversation(title="ZZ chat state test")
        db.add(conv)
        await db.flush()
        db.add(Message(conversation_id=conv.id, role="user", content="hi"))
        await db.commit()
        cid = conv.id
    yield cid
    async with Session() as db:
        await db.delete(await db.get(Conversation, cid))
        await db.commit()


async def row(client, cid):
    return next(c for c in (await client.get("/api/conversations")).json() if c["id"] == str(cid))


async def test_pinning_and_reading_do_not_move_a_chat(client, talk):
    before = await row(client, talk)
    assert (before["pinned"], before["unread"], before["answering"]) == (False, False, False)
    r = await client.put(f"/api/conversations/{talk}/pin", json={"pinned": True})
    assert r.status_code == 204
    assert (await client.put(f"/api/conversations/{talk}/seen")).status_code == 204
    after = await row(client, talk)
    assert after["pinned"] and after["updated_at"] == before["updated_at"]
    gone = uuid.uuid4()
    assert (await client.put(f"/api/conversations/{gone}/seen")).status_code == 404


class ClosedPage:
    """A socket whose page went away right after asking."""

    application_state = WebSocketState.DISCONNECTED
    app = types.SimpleNamespace(state=types.SimpleNamespace(graph=None))

    async def send_json(self, event):
        raise WebSocketDisconnect(1006)


async def test_an_answer_is_finished_after_the_page_closes_and_is_new_until_opened(
    client, talk, monkeypatch
):
    seen_while_writing = []

    async def fake_turn(graph, conv_id, content, history, emit, *args, **kwargs):
        await emit({"type": "token", "text": "Hel"})
        seen_while_writing.append((await row(client, conv_id))["answering"])
        return types.SimpleNamespace(
            text="Hello", sources=[], activity=[], lesson=None, cards=[],
            provider="p", model="m", fallback_used=False,
        )  # fmt: skip

    monkeypatch.setattr(chat, "run_turn", fake_turn)
    await chat._answer(ClosedPage(), talk, "hi again")
    assert seen_while_writing == [True]
    r = await row(client, talk)
    assert (r["unread"], r["answering"]) == (True, False)
    messages = (await client.get(f"/api/conversations/{talk}/messages")).json()
    assert messages[-1]["content"] == "Hello"
    await client.put(f"/api/conversations/{talk}/seen")
    assert (await row(client, talk))["unread"] is False


async def test_a_failed_turn_does_not_leave_the_chat_answering(client, talk, monkeypatch):
    async def broken(*args, **kwargs):
        raise RuntimeError("no model")

    monkeypatch.setattr(chat, "run_turn", broken)
    await chat._answer(ClosedPage(), talk, "hi again")
    r = await row(client, talk)
    assert (r["unread"], r["answering"]) == (False, False)


async def test_a_rating_is_kept_reaches_the_tutor_and_can_be_taken_back(client, talk):
    async with Session() as db:
        answer = Message(conversation_id=talk, role="assistant", content="A long answer")
        db.add(answer)
        await db.commit()
        url = f"/api/messages/{answer.id}/feedback"
    before = await memory.profile_summary()
    body = {"vote": "down", "reasons": ["too_long"]}
    assert (await client.put(url, json=body)).status_code == 204
    messages = (await client.get(f"/api/conversations/{talk}/messages")).json()
    assert messages[-1]["feedback"] == body
    assert "too long" in await memory.profile_summary()
    assert (await client.put(url, json={"vote": None})).status_code == 204
    assert await memory.profile_summary() == before
    assert (await client.put(url, json={"vote": "down", "reasons": ["x"]})).status_code == 422
    question = messages[0]["id"]
    r = await client.put(f"/api/messages/{question}/feedback", json={"vote": "up"})
    assert r.status_code == 404  # only answers are rated


def test_the_note_counts_complaints_and_stays_silent_without_them():
    down = {"vote": "down", "reasons": ["too_long", "other"]}
    assert memory.feedback_note([{"vote": "up", "reasons": []}]) == ""
    assert memory.feedback_note([{"vote": "down", "reasons": ["other"]}]) == ""
    assert memory.feedback_note([down, down]).endswith("too long (say it in fewer words), 2 times")
