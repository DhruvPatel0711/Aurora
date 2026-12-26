"""Pins, new-answer marks and ratings: what the chat list and the Tutor get to know."""

import asyncio
import types
import uuid
from datetime import timedelta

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


class OpenPage(ClosedPage):
    """A page that stays open: what it says is queued, what it hears is kept."""

    application_state = WebSocketState.CONNECTED
    headers: dict = {}
    client = None

    def __init__(self):
        self.says: asyncio.Queue = asyncio.Queue()
        self.heard: list[dict] = []

    async def accept(self):
        pass

    async def receive_json(self):
        said = await self.says.get()
        if said is None:
            raise WebSocketDisconnect(1001)
        return said

    async def send_json(self, event):
        self.heard.append(event)

    async def until(self, kind: str, times: int = 1):
        async with asyncio.timeout(10):
            while [e["type"] for e in self.heard].count(kind) < times:  # noqa: ASYNC110
                await asyncio.sleep(0.01)


async def test_a_stop_ends_only_the_answer_it_was_meant_for(client, talk, monkeypatch):
    async def fake_turn(graph, conv_id, content, history, emit, *args, stop, **kwargs):
        await emit({"type": "token", "text": "Hel"})
        if content != "quick":
            await stop.wait()
        return types.SimpleNamespace(
            text=f"{content}: {stop.is_set()}", sources=[], activity=[], lesson=None, cards=[],
            provider="p", model="m", fallback_used=False,
        )  # fmt: skip

    monkeypatch.setattr(chat, "run_turn", fake_turn)
    page = OpenPage()

    def ask(content):
        page.says.put_nowait(
            {"type": "user_message", "content": content, "conversation_id": str(talk)}
        )

    page.says.put_nowait({"type": "stop"})  # nothing is being written: ignored
    socket = asyncio.create_task(chat.chat_socket(page))  # ty: ignore[invalid-argument-type]
    ask("first")
    await page.until("token")
    page.says.put_nowait({"type": "stop"})
    page.says.put_nowait({"type": "stop"})  # twice, and one more after the answer has ended
    await page.until("message_done")
    page.says.put_nowait({"type": "stop"})
    ask("quick")
    await page.until("message_done", 2)
    page.says.put_nowait(None)
    await asyncio.wait_for(socket, 5)
    assert not [e for e in page.heard if e["type"] == "error"]
    saved = (await client.get(f"/api/conversations/{talk}/messages")).json()
    assert [m["content"] for m in saved[1:]] == ["first", "first: True", "quick", "quick: False"]


async def test_closing_the_page_is_not_a_stop(client, talk, monkeypatch):
    go_on = asyncio.Event()

    async def fake_turn(graph, conv_id, content, history, emit, *args, stop, **kwargs):
        await emit({"type": "token", "text": "Hel"})
        await go_on.wait()
        return types.SimpleNamespace(
            text=f"stopped: {stop.is_set()}", sources=[], activity=[], lesson=None, cards=[],
            provider="p", model="m", fallback_used=False,
        )  # fmt: skip

    monkeypatch.setattr(chat, "run_turn", fake_turn)
    page = OpenPage()
    socket = asyncio.create_task(chat.chat_socket(page))  # ty: ignore[invalid-argument-type]
    page.says.put_nowait({"type": "user_message", "content": "hi", "conversation_id": str(talk)})
    await page.until("token")
    page.says.put_nowait(None)
    await asyncio.sleep(0.05)
    assert not socket.done()
    go_on.set()
    await asyncio.wait_for(socket, 5)
    saved = (await client.get(f"/api/conversations/{talk}/messages")).json()
    assert saved[-1]["content"] == "stopped: False"


async def test_a_failed_turn_does_not_leave_the_chat_answering(client, talk, monkeypatch):
    async def broken(*args, **kwargs):
        raise RuntimeError("no model")

    monkeypatch.setattr(chat, "run_turn", broken)
    await chat._answer(ClosedPage(), talk, "hi again")
    r = await row(client, talk)
    assert (r["unread"], r["answering"]) == (False, False)


async def test_a_chat_and_its_board_cannot_answer_at_the_same_time(client, talk, monkeypatch):
    started, finish, asked = asyncio.Event(), asyncio.Event(), []

    async def slow_turn(graph, conv_id, content, *args, **kwargs):
        asked.append(content)
        started.set()
        await finish.wait()
        return types.SimpleNamespace(
            text="Done", sources=[], activity=[], lesson=None, cards=[],
            provider="p", model="m", fallback_used=False,
        )  # fmt: skip

    monkeypatch.setattr(chat, "run_turn", slow_turn)
    monkeypatch.setattr(chat, "RENEW", 0.05)
    monkeypatch.setattr(chat, "ANSWER_LIMIT", timedelta(seconds=0.5))
    first = asyncio.create_task(chat._answer(OpenPage(), talk, "from the chat"))
    await started.wait()
    await asyncio.sleep(0.8)  # longer than the limit: the claim is renewed while it writes
    board = OpenPage()
    await chat._answer(board, talk, "from the board")
    assert board.heard == [{"type": "error", "message": chat.BUSY}]
    finish.set()
    await first
    messages = (await client.get(f"/api/conversations/{talk}/messages")).json()
    assert "from the board" not in [m["content"] for m in messages]
    await chat._answer(board, talk, "from the board again")
    assert asked == ["from the chat", "from the board again"]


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
