"""One zip with everything Aurora keeps about the person who asks: rows as JSON, and their files."""

import asyncio
import json
import re
import tempfile
import zipfile
from collections.abc import Iterator
from datetime import date
from pathlib import Path
from typing import IO

from fastapi import APIRouter
from fastapi.responses import StreamingResponse
from sqlalchemy import select

from app import documents, skills
from app import models as m
from app.db import Session
from app.users import OWNER_ID, current_id

router = APIRouter()

TABLES = (
    m.Conversation, m.Message, m.Board, m.BoardSnapshot, m.Flashcard, m.Document,
    m.ConversationDocument, m.Chunk, m.SavedScene, m.LearnerProfile, m.Observation, m.LlmCall,
    m.OwnKey, m.OwnKeyCall, m.NeedChoice,
)  # fmt: skip
SKIP = {"embedding", "tsv", "stored_path", "secret"}  # made from the text, a path here, a key

README = """Everything Aurora keeps about you.

data/    one JSON file per table: chats and messages (pictures as base64), boards, flashcards,
         visuals, your learner profile and what it is based on, the text of your files, and every
         request sent to a model for you (llm_calls)
files/   the files you uploaded
made/    the files the tutor made for you

Left out: your password (only a hash of it exists), your login sessions and your own API keys
(only their names, addresses and limits are here); the search index made
from your files; and the tutor's working memory of each chat, which repeats the messages.
"""


async def _tables() -> dict[str, list[dict]]:
    out: dict[str, list[dict]] = {}
    async with Session() as db:
        user = await db.get(m.User, current_id())
        assert user is not None
        account = ("username", "created_at", "privacy_page")
        out["account"] = [{k: getattr(user, k) for k in account}]
        for model in TABLES:
            # columns of the model, not of its table: only those are narrowed to this person
            wanted = [c for c in model.__mapper__.column_attrs if c.key not in SKIP]
            query = select(*(getattr(model, c.key) for c in wanted))
            if model is m.LlmCall:  # the one table users.only_mine does not cover
                query = query.where(m.LlmCall.user_id == current_id())
            out[model.__tablename__] = [dict(row) for row in (await db.execute(query)).mappings()]
    return out


def _files(rows: dict[str, list[dict]]) -> Iterator[tuple[Path, str]]:
    for doc in rows["documents"]:
        for path in (documents.UPLOAD_DIR / str(doc["id"])).glob("original*"):
            name = re.sub(r"[^\w .-]", "_", doc["source"])[-100:]
            yield path, f"files/{str(doc['id'])[:8]} {name}"
    made = [skills.exports_dir(current_id())]
    if current_id() == OWNER_ID:  # files made before there were accounts have no folder per person
        made += [p for p in skills.EXPORTS_DIR.glob("*") if re.fullmatch(r"[a-f0-9]{12}", p.name)]
    for folder in made:
        for path in folder.rglob("*"):
            if path.is_file():
                yield path, f"made/{path.parent.name}/{path.name}"


def _write(rows: dict[str, list[dict]]) -> IO[bytes]:
    out = tempfile.TemporaryFile()  # on disk, not in memory; gone as soon as it is closed
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("README.txt", README)
        for name, found in rows.items():
            text = json.dumps(found, ensure_ascii=False, indent=1, default=str)
            z.writestr(f"data/{name}.json", text)
        for path, name in _files(rows):
            z.write(path, name)
    return out


def _pieces(file: IO[bytes]) -> Iterator[bytes]:
    with file:
        while piece := file.read(1024 * 1024):
            yield piece


@router.get("/api/auth/export")
async def export_everything():
    file = await asyncio.to_thread(_write, await _tables())
    size = file.tell()
    file.seek(0)
    name = f"aurora-{date.today()}.zip"
    return StreamingResponse(
        _pieces(file),
        media_type="application/zip",
        headers={
            "Content-Disposition": f'attachment; filename="{name}"',
            "Content-Length": str(size),
            "Cache-Control": "no-store",
        },
    )
