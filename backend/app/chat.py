"""Chat API: REST for history, WebSocket for streaming replies."""

import asyncio
import re
import uuid
from datetime import UTC, datetime, timedelta
from typing import Literal

from fastapi import APIRouter, HTTPException, WebSocket, WebSocketDisconnect
from langchain_core.messages import AIMessage, BaseMessage, HumanMessage
from pydantic import BaseModel, Field, ValidationError
from sqlalchemy import exists, func, select, update
from starlette.websockets import WebSocketState

from app import board_context, limits
from app.agent.runner import run_turn
from app.auth import session_user
from app.board_doc import check
from app.db import Session
from app.guard import device_allowed, local_origin
from app.models import Board, Conversation, ConversationDocument, Document, Message
from app.scenes import validate_scene
from app.users import become

router = APIRouter()

MAX_MESSAGE_CHARS = 20_000
MAX_IMAGES = 3
MAX_IMAGE_CHARS = 2_500_000  # base64 text per picture (about 1.8 MB); the page shrinks them first
IMAGE_TYPES = {"image/jpeg", "image/png", "image/webp"}
HISTORY_MESSAGES = 30  # shortcut: last N messages only; summarise older history in M6


ANSWER_LIMIT = timedelta(minutes=1)  # renewed while answering; after a crash the chat frees itself
RENEW = 20  # seconds between renewals
BUSY = (
    "The tutor is still answering in this conversation, maybe in another tab or on its board. "
    "Wait for that answer, then ask again."
)


class ConversationOut(BaseModel):
    id: uuid.UUID
    title: str
    updated_at: datetime
    pinned: bool
    unread: bool  # an answer came after the learner last opened the chat
    answering: bool  # the tutor is writing in it right now


class MessageOut(BaseModel):
    id: uuid.UUID
    role: str
    content: str
    provider: str | None
    model: str | None
    fallback_used: bool
    sources: list[dict] | None
    activity: list[dict] | None
    lesson: dict | None
    images: list[dict] | None
    cards: list[dict] | None
    feedback: dict | None
    created_at: datetime


class ImageIn(BaseModel):
    mime: str
    data: str  # base64, no prefix


class UserMessageIn(BaseModel):
    type: str
    content: str
    images: list[ImageIn] = []
    # materials picked for this one message (@ or the + menu): the answer reads only these
    documents: list[uuid.UUID] = Field(default=[], max_length=10)
    conversation_id: uuid.UUID | None = None
    board_id: uuid.UUID | None = None  # asked from a board: its blocks are context
    selected: list[str] = []
    center: tuple[float, float] | None = None


@router.get("/api/conversations", response_model=list[ConversationOut])
async def list_conversations():
    async with Session() as db:
        # A chat made only so materials could be added is hidden until it has a message or a file.
        has_message = exists().where(Message.conversation_id == Conversation.id)
        has_file = exists().where(ConversationDocument.conversation_id == Conversation.id)
        unread = exists().where(
            Message.conversation_id == Conversation.id,
            Message.role == "assistant",
            Message.created_at > Conversation.seen_at,
        )
        rows = await db.execute(
            select(Conversation, unread)
            .where(has_message | has_file)
            .order_by(Conversation.updated_at.desc())
        )
        now = datetime.now(UTC)
        return [
            ConversationOut(
                id=c.id,
                title=c.title,
                updated_at=c.updated_at,
                pinned=c.pinned,
                unread=new,
                answering=bool(c.answering_until and c.answering_until > now),
            )
            for c, new in rows
        ]


async def _change(model, item_id: uuid.UUID, **values) -> None:
    async with Session() as db:
        found = await db.scalar(
            update(model).where(model.id == item_id).values(**values).returning(model.id)
        )
        if found is None:
            raise HTTPException(404, "not found")
        await db.commit()


class PinIn(BaseModel):
    pinned: bool


@router.put("/api/conversations/{conversation_id}/pin", status_code=204)
async def pin_conversation(conversation_id: uuid.UUID, body: PinIn):
    await _change(Conversation, conversation_id, pinned=body.pinned)


@router.put("/api/conversations/{conversation_id}/seen", status_code=204)
async def mark_seen(conversation_id: uuid.UUID):
    await _change(Conversation, conversation_id, seen_at=func.now())


class FeedbackIn(BaseModel):
    vote: Literal["up", "down"] | None  # None takes the rating back
    reasons: list[Literal["inaccurate", "too_long", "too_hard", "off_topic", "other"]] = Field(
        default=[], max_length=5
    )


@router.put("/api/messages/{message_id}/feedback", status_code=204)
async def rate_answer(message_id: uuid.UUID, body: FeedbackIn):
    """Keep the learner's rating of an answer; the Tutor reads the newest ones (memory.py)."""
    async with Session() as db:
        message = await db.get(Message, message_id)
        if message is None or message.role != "assistant":
            raise HTTPException(404, "no answer with that id")
        message.feedback = body.model_dump() if body.vote else None
        await db.commit()


@router.get("/api/conversations/{conversation_id}/messages", response_model=list[MessageOut])
async def list_messages(conversation_id: uuid.UUID):
    async with Session() as db:
        if await db.get(Conversation, conversation_id) is None:
            raise HTTPException(404, "conversation not found")
        rows = await db.scalars(
            select(Message)
            .where(Message.conversation_id == conversation_id)
            .order_by(Message.created_at)
        )
        return list(rows)


@router.websocket("/ws")
async def chat_socket(ws: WebSocket):
    if not local_origin(ws.headers.get("origin")) or not device_allowed(ws):
        await ws.close(code=1008)  # a page on another website: refused before anything is read
        return
    user = await session_user(ws)
    if user is None:
        await ws.close(code=1008)
        return
    become(user)  # before any task starts: each one copies who it works for
    await ws.accept()
    inbox: asyncio.Queue[tuple[object, asyncio.Event] | None] = asyncio.Queue()
    listening = asyncio.create_task(_listen(ws, inbox))
    try:
        while (heard := await inbox.get()) is not None:
            raw, stop = heard
            if await session_user(ws) != user:  # logged out, or the account is gone
                await ws.close(code=1008)
                return
            try:
                msg = UserMessageIn.model_validate(raw)
            except ValidationError as e:
                await ws.send_json({"type": "error", "message": f"bad message: {e}"})
                continue
            if msg.type != "user_message":
                await ws.send_json({"type": "error", "message": f"unknown type {msg.type}"})
                continue
            content = msg.content.strip()
            if not content or len(content) > MAX_MESSAGE_CHARS:
                await ws.send_json({"type": "error", "message": "message empty or too long"})
                continue
            images = [i.model_dump() for i in msg.images]
            if len(images) > MAX_IMAGES or any(
                i["mime"] not in IMAGE_TYPES
                or len(i["data"]) > MAX_IMAGE_CHARS
                or not re.fullmatch(r"[A-Za-z0-9+/=]+", i["data"])
                for i in images
            ):
                await ws.send_json(
                    {"type": "error", "message": "Pictures must be jpeg, png or webp, up to three."}
                )
                continue
            board = None
            if msg.board_id:
                board = await _board_for_turn(msg.board_id, msg.selected[:50], msg.center)
                if board is None:
                    await ws.send_json({"type": "error", "message": "That board does not exist."})
                    continue
                await ws.send_json({"type": "board_context", "seen": board["seen"]})
            conversation_id = uuid.UUID(board["conversation_id"]) if board else msg.conversation_id
            if message := await limits.wait_needed():
                await ws.send_json({"type": "error", "message": message})
                continue
            await _answer(ws, conversation_id, content, images, board, msg.documents, stop)
            if ws.application_state != WebSocketState.CONNECTED:
                return  # the page closed while the answer was being written
    except WebSocketDisconnect:
        pass
    finally:
        listening.cancel()


async def _listen(ws: WebSocket, inbox: asyncio.Queue) -> None:
    """Keep reading while an answer is written, so {"type": "stop"} is heard at once. Anything else
    waits its turn in the inbox with its own stop signal: a late stop cannot end the next answer.
    A closed page is not a stop: the answer in progress is finished and saved."""
    stop = asyncio.Event()
    try:
        while True:
            try:
                raw = await ws.receive_json()
            except (ValueError, KeyError):  # not JSON, or not text: refused with the other bad ones
                raw = None
            if isinstance(raw, dict) and raw.get("type") == "stop":
                stop.set()
                continue
            stop = asyncio.Event()
            inbox.put_nowait((raw, stop))
    except (WebSocketDisconnect, RuntimeError):
        pass
    finally:
        inbox.put_nowait(None)


async def _board_for_turn(
    board_id: uuid.UUID, selected: list[str], center: tuple[float, float] | None
) -> dict | None:
    async with Session() as db:
        board = await db.get(Board, board_id)
    if board is None:
        return None
    doc = check(board.doc)
    context, seen = board_context.build(doc, selected, center)
    return {
        "id": str(board.id),
        "conversation_id": str(board.conversation_id),
        "blocks": {b.id: b.type for b in doc.blocks},
        "context": context,
        "seen": seen,
    }


async def _tell(ws: WebSocket, event: dict) -> None:
    """Send to the page. A page that was closed must not stop the answer: it is saved for later."""
    try:
        await ws.send_json(event)
    except (WebSocketDisconnect, RuntimeError):
        pass


async def _answer(
    ws: WebSocket,
    conversation_id: uuid.UUID | None,
    content: str,
    images: list[dict] | None = None,
    board: dict | None = None,
    documents: list[uuid.UUID] | None = None,
    stop: asyncio.Event | None = None,
) -> None:
    async with Session() as db:
        # locked: a chat and its board share one memory, so two questions at once would mix there
        conv = (
            await db.get(Conversation, conversation_id, with_for_update=True)
            if conversation_id
            else None
        )
        now = datetime.now(UTC)
        if conv and conv.answering_until and conv.answering_until > now:
            await _tell(ws, {"type": "error", "message": BUSY})
            return
        if conv is None:
            conv = Conversation(title=content[:80])
            db.add(conv)
            await db.flush()
            conv.langgraph_thread_id = str(conv.id)
        if conv.title == "New chat":  # made empty so materials could be added first
            conv.title = content[:80]
        conv.answering_until = now + ANSWER_LIMIT
        db.add(Message(conversation=conv, role="user", content=content, images=images or None))
        picked = list(await db.scalars(select(Document.id).where(Document.id.in_(documents or []))))
        for did in picked:  # a material picked for a message joins the chat's materials
            if await db.get(ConversationDocument, (conv.id, did)) is None:
                db.add(ConversationDocument(conversation_id=conv.id, document_id=did))
        await db.commit()
        rows = list(
            await db.scalars(
                select(Message)
                .where(Message.conversation_id == conv.id)
                .order_by(Message.created_at.desc())
                .limit(HISTORY_MESSAGES)
            )
        )[::-1]
        conv_id = conv.id
    renewing = asyncio.create_task(_stay_answering(conv_id))
    try:
        done = await _write_answer(ws, conv_id, content, rows, images, board, picked, stop)
    finally:
        renewing.cancel()
        await asyncio.gather(renewing, return_exceptions=True)
        await _set_answering(conv_id, None)
    await _tell(ws, done)


async def _stay_answering(conv_id: uuid.UUID) -> None:
    while True:
        await asyncio.sleep(RENEW)
        await _set_answering(conv_id, datetime.now(UTC) + ANSWER_LIMIT)


async def _set_answering(conv_id: uuid.UUID, until: datetime | None) -> None:
    async with Session() as db:
        await db.execute(
            update(Conversation).where(Conversation.id == conv_id).values(answering_until=until)
        )
        await db.commit()


async def _write_answer(
    ws: WebSocket,
    conv_id: uuid.UUID,
    content: str,
    rows: list[Message],
    images: list[dict] | None,
    board: dict | None,
    picked: list[uuid.UUID],
    stop: asyncio.Event | None,
) -> dict:
    """Run the turn and save the answer; returns the last event for the page."""

    async def emit(event: dict) -> None:
        await _tell(ws, event)

    await emit({"type": "conversation", "id": str(conv_id)})

    # Earlier messages, without the one just saved: they only seed a thread with no checkpoint.
    history: list[BaseMessage] = [
        HumanMessage(m.content) if m.role == "user" else AIMessage(m.content) for m in rows[:-1]
    ]
    try:
        result = await run_turn(
            ws.app.state.graph,
            conv_id,
            content,
            history,
            emit,
            images or [],
            board,
            focus=picked,
            stop=stop,
        )
    except Exception as e:  # noqa: BLE001 - report to the learner, keep the socket open
        return {"type": "error", "message": f"The tutor could not answer: {e}"}
    if not result.text.strip():
        return {"type": "error", "message": "The tutor gave no answer. Try again."}

    async with Session() as db:
        reply = Message(
            conversation_id=conv_id,
            role="assistant",
            content=result.text,
            agent="tutor",
            sources=result.sources or None,
            activity=result.activity or None,
            lesson=result.lesson,
            cards=result.cards or None,
            provider=result.provider,
            model=result.model,
            fallback_used=result.fallback_used,
        )
        db.add(reply)
        conv = await db.get(Conversation, conv_id)
        if conv:
            conv.updated_at = func.now()
            if board and ws.application_state == WebSocketState.CONNECTED:
                conv.seen_at = func.now()  # read on the board, so not new in the chat list
        await db.commit()
    return {
        "type": "message_done",
        "message_id": str(reply.id),
        "provider": reply.provider,
        "model": reply.model,
        "fallback_used": reply.fallback_used,
    }


class LessonIn(BaseModel):
    scene: dict


@router.put("/api/messages/{message_id}/lesson", status_code=204)
async def save_lesson(message_id: uuid.UUID, body: LessonIn):
    """Keep a lesson as the learner left it (for example with detour steps added)."""
    report = await validate_scene(body.scene)
    if not report.ok:
        raise HTTPException(422, "That scene does not pass the checker.")
    async with Session() as db:
        message = await db.get(Message, message_id)
        if message is None or message.lesson is None:
            raise HTTPException(404, "no lesson on that message")
        message.lesson = body.scene
        await db.commit()
