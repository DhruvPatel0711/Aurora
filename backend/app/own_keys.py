"""Each person's own API keys: saved encrypted, counted, and chosen per need.

The encryption key is a file outside the database and outside the backups (`data/own-keys.key`),
made when the first key is saved. Without it the saved keys cannot be read by anyone: their owners
paste them again, and nothing else is lost. A key is encrypted together with its account, its id
and its address, so a row that was copied to another account or given another address stays shut.

A saved key is never sent to the browser. It is read for one call at a time and goes nowhere but
into `own_net.Guarded` (or Google's own library, for Gemini).
"""

import asyncio
import base64
import io
import logging
import os
import re
import secrets
import uuid
import wave
from dataclasses import dataclass, field
from pathlib import Path
from urllib.parse import urlsplit

from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, Field, SecretStr, ValidationError
from sqlalchemy import delete, func, insert, select, text
from sqlalchemy.dialects.postgresql import insert as upsert

from app import own_net
from app.config import ROOT, settings
from app.db import Session, engine
from app.models import NeedChoice, OwnKey, OwnKeyCall, User
from app.own_net import KeyStop
from app.users import current_id, current_or_none

log = logging.getLogger(__name__)
router = APIRouter()

# The version of the privacy page (frontend/src/keys/privacyText.ts). A new kind of data that leaves
# this computer needs a higher number, so that everyone is asked again.
PAGE = 1
DAY = 24 * 3600
MOST_KEYS = 20


@dataclass(frozen=True)
class Company:
    name: str
    address: str
    rules: str  # what it says it does with what it gets
    speech: bool = True  # has /audio/transcriptions; read in their documents on 2026-12-31


COMPANIES = [
    Company("Groq", "https://api.groq.com/openai/v1", "https://console.groq.com/docs/your-data"),
    Company(
        "Google Gemini",
        "https://generativelanguage.googleapis.com/v1beta/openai",
        "https://ai.google.dev/gemini-api/terms",
        speech=False,
    ),
    Company(
        "OpenAI",
        "https://api.openai.com/v1",
        "https://developers.openai.com/api/docs/guides/your-data",
    ),
    Company(
        "Mistral", "https://api.mistral.ai/v1", "https://legal.mistral.ai/terms/privacy-policy"
    ),
    Company(
        "OpenRouter",
        "https://openrouter.ai/api/v1",
        "https://openrouter.ai/docs/guides/privacy/data-collection",
    ),
    Company(
        "Claude",
        "https://api.anthropic.com/v1",
        "https://www.anthropic.com/legal/commercial-terms",
        speech=False,
    ),
]
BY_ADDRESS = {c.address: c for c in COMPANIES}

# What Aurora needs a model for, and the tasks in llm.ROUTES each one covers.
NEEDS: dict[str, tuple[str, ...]] = {
    "answers": ("tutor_agent", "tutor_chat"),
    "visuals": ("lesson_scene",),
    "helpers": (
        "assess", "rag_rewrite", "rag_grade", "citation_check", "lesson_critic", "lesson_plan",
        "memory",
    ),
    "pictures": ("tutor_vision",),
    "speech": (),
}  # fmt: skip
NEED_OF = {task: need for need, tasks in NEEDS.items() for task in tasks}


# ---- the encryption key ---------------------------------------------------------------------


def _file() -> Path:
    return Path(settings.own_keys_file) if settings.own_keys_file else ROOT / "data/own-keys.key"


def _file_key(make: bool = False) -> bytes:
    path = _file()
    if make and not path.exists():
        path.parent.mkdir(parents=True, exist_ok=True)
        draft = path.with_name(f"{path.name}.{secrets.token_hex(4)}")
        draft.touch(mode=0o600)
        draft.write_bytes(AESGCM.generate_key(256))
        try:
            os.link(
                draft, path
            )  # fails when another server process was first: then that one counts
        except FileExistsError:
            pass
        finally:
            draft.unlink()
    try:
        key = path.read_bytes()
    except FileNotFoundError:
        key = b""
    if len(key) != 32:
        raise KeyStop("This saved key can no longer be read. Paste it again.")
    return key


def _belongs(user: uuid.UUID, key_id: uuid.UUID, address: str) -> bytes:
    return f"{user}|{key_id}|{address}".encode()


def lock(secret: str, user: uuid.UUID, key_id: uuid.UUID, address: str) -> bytes:
    nonce = os.urandom(12)
    box = AESGCM(_file_key(make=True))
    return nonce + box.encrypt(nonce, secret.encode(), _belongs(user, key_id, address))


def unlock(stored: bytes, user: uuid.UUID, key_id: uuid.UUID, address: str) -> str:
    box = AESGCM(_file_key())
    try:
        return box.decrypt(stored[:12], stored[12:], _belongs(user, key_id, address)).decode()
    except InvalidTag:
        raise KeyStop("This saved key can no longer be read. Paste it again.") from None


# ---- using a key ----------------------------------------------------------------------------


@dataclass(frozen=True)
class Chosen:
    """What answers a need, without the key itself."""

    key_id: uuid.UUID
    name: str
    address: str
    model: str


@dataclass(frozen=True)
class Taken:
    name: str
    address: str
    secret: str = field(repr=False)


async def chosen(need: str) -> Chosen | None:
    """The current person's own choice, if there is one and they agreed to the privacy page."""
    user = current_or_none()
    if user is None:  # a script without a person uses the shared models
        return None
    async with Session() as db:
        row = (
            await db.execute(
                select(OwnKey.id, OwnKey.name, OwnKey.address, NeedChoice.model)
                .join(NeedChoice, NeedChoice.key_id == OwnKey.id)
                .join(User, User.id == OwnKey.user_id)
                .where(
                    NeedChoice.need == need,
                    NeedChoice.user_id == user,
                    OwnKey.user_id == user,
                    User.privacy_page == PAGE,
                )
            )
        ).first()
    return Chosen(*row) if row else None


async def take(key_id: uuid.UUID) -> Taken:
    """The key for one call, which is counted first. KeyStop when the limit is reached."""
    user = current_id()
    async with engine.begin() as db:  # plain SQL is not narrowed for us: user_id is asked here
        row = (
            await db.execute(
                select(OwnKey.name, OwnKey.address, OwnKey.secret, OwnKey.day_limit)
                .join(User, User.id == OwnKey.user_id)
                .where(OwnKey.id == key_id, OwnKey.user_id == user, User.privacy_page == PAGE)
                .with_for_update(of=OwnKey)  # two calls at once must not both be the last one
            )
        ).first()
        if row is None:
            raise KeyStop("This key is no longer there.")
        secret = unlock(row.secret, user, key_id, row.address)
        mine = OwnKeyCall.key_id == key_id
        age = func.extract("epoch", func.clock_timestamp() - OwnKeyCall.at)
        await db.execute(delete(OwnKeyCall).where(mine, age >= DAY))
        used = await db.scalar(select(func.count()).select_from(OwnKeyCall).where(mine)) or 0
        if row.day_limit is not None and used >= row.day_limit:
            raise KeyStop(f"Your limit of {row.day_limit} calls a day for {row.name} is reached.")
        await db.execute(insert(OwnKeyCall).values(key_id=key_id))
    return Taken(row.name, row.address, secret)


async def hear(choice: Chosen, audio: bytes, filename: str, content_type: str) -> str:
    """What was said in a recording, from the person's own company. KeyStop says what went wrong."""
    try:
        key = await take(choice.key_id)
        async with own_net.client(key.address, key.secret, 30) as client:
            r = await client.post(
                "/audio/transcriptions",
                data={"model": choice.model, "response_format": "json"},
                files={"file": (filename, audio, content_type)},
            )
            r.raise_for_status()
        said = own_net.read_json(r).get("text")
        if not isinstance(said, str):
            raise ValueError("no text")
        return said.strip()
    except Exception as e:  # noqa: BLE001 - every kind becomes one safe sentence
        raise KeyStop(speech_error(e, choice)) from None


def speech_error(e: Exception, choice: Chosen) -> str:
    if isinstance(e, own_net.httpx.HTTPStatusError):
        e.status_code = e.response.status_code  # ty: ignore[unresolved-attribute]
    return own_net.what_went_wrong(e, choice.name, choice.model)


# ---- the page in Personalization ------------------------------------------------------------


class KeyIn(BaseModel):
    company: str = Field(max_length=40)  # a name in COMPANIES; anything else takes `address`
    address: str = Field(default="", max_length=600)
    name: str = Field(default="", max_length=60)
    key: SecretStr


class NewSecret(BaseModel):
    key: SecretStr


class LimitIn(BaseModel):
    day_limit: int | None = Field(ge=1, le=1_000_000)


class AgreeIn(BaseModel):
    page: int | None  # the version that was read; null takes it back


class ChoiceIn(BaseModel):
    key_id: uuid.UUID
    model: str = Field(min_length=1, max_length=100, pattern=r"^\s*[!-~]+\s*$")


async def _read[T: BaseModel](request: Request, form: type[T]) -> T:
    """FastAPI repeats a refused body in its answer, and this one holds a key: so by hand."""
    try:
        return form.model_validate_json(await request.body())
    except ValidationError:
        raise HTTPException(422, "Something is missing. Fill in the form again.") from None


def _tidy_secret(secret: SecretStr) -> str:
    value = secret.get_secret_value().strip()
    if not re.fullmatch(r"[!-~]{8,2000}", value):
        raise HTTPException(422, "This does not look like a key. Copy it again, without spaces.")
    return value


async def _agreed(db) -> bool:
    return await db.scalar(select(User.privacy_page).where(User.id == current_id())) == PAGE


async def _mine(db, key_id: uuid.UUID) -> OwnKey:
    key = await db.scalar(select(OwnKey).where(OwnKey.id == key_id))
    if key is None:
        raise HTTPException(404, "This key is no longer there.")
    return key


def _readable(key: OwnKey) -> bool:
    try:
        return bool(unlock(key.secret, key.user_id, key.id, key.address))
    except KeyStop:
        return False


def _tested() -> dict[str, dict[str, str]]:
    """The model Aurora itself uses for each need, by company: the first try for an own key."""
    from app import llm, voice

    out: dict[str, dict[str, str]] = {need: {} for need in NEEDS}
    names = {"groq": "Groq", "gemini": "Google Gemini"}
    for need, tasks in NEEDS.items():
        for task in tasks:
            for route in llm.ROUTES[task]:
                if route.provider in names:
                    out[need].setdefault(names[route.provider], route.model)
    out["speech"]["Groq"] = voice.MODEL
    del out["pictures"]["Groq"]  # may not see pictures: not tried live
    return out


@router.get("/api/keys")
async def state() -> dict:
    """Everything the page shows. A key is only named, never sent."""
    async with Session() as db:
        since = func.clock_timestamp() - func.make_interval(0, 0, 0, 1)
        counts = await db.execute(
            select(OwnKeyCall.key_id, func.count())
            .where(OwnKeyCall.at > since)
            .group_by(OwnKeyCall.key_id)
        )
        used = {key_id: n for key_id, n in counts}
        keys = list(await db.scalars(select(OwnKey).order_by(func.lower(OwnKey.name))))
        choices = list(await db.scalars(select(NeedChoice)))
        page = await db.scalar(select(User.privacy_page).where(User.id == current_id()))
    return {
        "page": PAGE,
        "agreed": page == PAGE,
        "companies": [{"name": c.name, "rules": c.rules, "speech": c.speech} for c in COMPANIES],
        "keys": [
            {
                "id": k.id,
                "name": k.name,
                "company": BY_ADDRESS[k.address].name if k.address in BY_ADDRESS else None,
                "host": urlsplit(k.address).hostname,
                "day_limit": k.day_limit,
                "used": used.get(k.id, 0),
                "readable": _readable(k),
            }
            for k in keys
        ],
        "choices": {c.need: {"key_id": c.key_id, "model": c.model} for c in choices},
        "tested": _tested(),
    }


@router.put("/api/keys/agreement")
async def agree(body: AgreeIn) -> dict:
    if body.page not in (None, PAGE):
        raise HTTPException(409, "The privacy page has changed. Reload and read it again.")
    async with Session() as db:
        user = await db.get(User, current_id())
        assert user is not None
        user.privacy_page = body.page
        await db.commit()
    return await state()


@router.post("/api/keys", status_code=201)
async def add(request: Request) -> dict:
    body = await _read(request, KeyIn)
    secret = _tidy_secret(body.key)
    company = next((c for c in COMPANIES if c.name == body.company), None)
    name = " ".join((body.name or (company.name if company else "")).split())
    if not re.fullmatch(r"\w[\w .()-]{0,39}", name):
        raise HTTPException(422, "Give the key a short name, up to 40 letters and numbers.")
    try:
        address = company.address if company else own_net.tidy(body.address)
        if company is None:
            parts = urlsplit(address)
            await own_net.public_address(parts.hostname or "", parts.port or 443)
    except KeyStop as e:
        raise HTTPException(422, str(e)) from None
    user = current_id()
    async with Session() as db:
        # one at a time per person, or two tabs could pass the count together
        await db.execute(text("SELECT pg_advisory_xact_lock(hashtext(:u))"), {"u": f"keys {user}"})
        if not await _agreed(db):
            raise HTTPException(403, "Read and agree to the privacy page first.")
        if (await db.scalar(select(func.count(OwnKey.id))) or 0) >= MOST_KEYS:
            raise HTTPException(409, f"You have {MOST_KEYS} keys. Remove one first.")
        same = select(OwnKey.id).where(func.lower(OwnKey.name) == name.lower())
        if await db.scalar(same):
            raise HTTPException(
                409, f"You already have a key named {name}. Replace it, or choose another name."
            )
        key_id = uuid.uuid4()
        db.add(
            OwnKey(
                id=key_id, name=name, address=address, day_limit=100,
                secret=await asyncio.to_thread(lock, secret, user, key_id, address),
            )
        )  # fmt: skip
        await db.commit()
    return await state()


@router.put("/api/keys/{key_id}")
async def replace(key_id: uuid.UUID, request: Request) -> dict:
    """A new key for the same address. The address itself never changes: that needs a new key."""
    secret = _tidy_secret((await _read(request, NewSecret)).key)
    async with Session() as db:
        key = await _mine(db, key_id)
        key.secret = await asyncio.to_thread(lock, secret, key.user_id, key.id, key.address)
        await db.commit()
    _wake(key_id)
    return await state()


@router.put("/api/keys/{key_id}/limit")
async def set_limit(key_id: uuid.UUID, body: LimitIn) -> dict:
    async with Session() as db:
        (await _mine(db, key_id)).day_limit = body.day_limit
        await db.commit()
    _wake(key_id)
    return await state()


@router.delete("/api/keys/{key_id}")
async def remove(key_id: uuid.UUID) -> dict:
    """The key, its count and the choices that used it. Those needs go back to the shared models."""
    async with Session() as db:
        await db.delete(await _mine(db, key_id))
        await db.commit()
    return await state()


def _need(need: str) -> str:
    if need not in NEEDS:
        raise HTTPException(404, "There is no such need.")
    return need


@router.put("/api/needs/{need}")
async def choose(need: str, body: ChoiceIn) -> dict:
    _need(need)
    async with Session() as db:
        key = await _mine(db, body.key_id)  # another person's key is "no longer there"
        company = BY_ADDRESS.get(key.address)
        if need == "speech" and company and not company.speech:
            raise HTTPException(422, f"{company.name} does not write down speech this way.")
        row = {"key_id": key.id, "model": body.model.strip()}
        await db.execute(
            upsert(NeedChoice)
            .values(user_id=current_id(), need=need, **row)
            .on_conflict_do_update(index_elements=["user_id", "need"], set_=row)
        )
        await db.commit()
    _wake(body.key_id)
    return await state()


@router.delete("/api/needs/{need}")
async def use_shared(need: str) -> dict:
    async with Session() as db:
        await db.execute(delete(NeedChoice).where(NeedChoice.need == _need(need)))
        await db.commit()
    return await state()


def _wake(key_id: uuid.UUID) -> None:
    from app import llm

    llm.wake(key_id)


# ---- "Check it, 1 call" ---------------------------------------------------------------------


class Sum(BaseModel):
    """The result of an addition."""

    result: int


class Seen(BaseModel):
    """What a picture shows."""

    title: str
    description: str


@router.post("/api/needs/{need}/check")
async def check(need: str) -> dict:
    """One call with something made up, in the form this need uses. Passing is not a full test."""
    choice = await chosen(_need(need))
    if choice is None:
        raise HTTPException(409, "Choose a key and a model first, and agree to the privacy page.")
    _wake(choice.key_id)
    try:
        good, said = await asyncio.wait_for(CHECKS[need](choice), 60)
    except Exception as e:  # noqa: BLE001 - the company's words could hold the key
        good, said = False, own_net.what_went_wrong(e, choice.name, choice.model)
    return {"good": good, "text": said, "state": await state()}


async def _model(choice: Chosen, need: str):
    from app import llm

    return await llm.own_model(llm.own_route(choice, NEEDS[need][0]))


async def _structured(choice: Chosen, need: str, ask: list, form: type[BaseModel]):
    model = (await _model(choice, need)).with_structured_output(
        form, method="json_schema", include_raw=True
    )
    out = await model.ainvoke(ask)
    if out.get("parsed") is None:
        raise ValueError("no usable answer")
    return out["parsed"]


async def _check_answers(choice: Chosen) -> tuple[bool, str]:
    model = (await _model(choice, "answers")).bind_tools([Sum])
    full = None
    async for part in model.astream("Add 19 and 23. Give the result by calling the function Sum."):
        full = part if full is None else full + part
    if full is not None and [c["args"] for c in full.tool_calls] == [{"result": 42}]:
        return True, "It answers, and it can use Aurora's tools."
    return False, "It answers, but did not use a tool. The tutor needs that to search and draw."


async def _check_form(choice: Chosen, need: str) -> tuple[bool, str]:
    got = await _structured(choice, need, [("user", "Add 19 and 23.")], Sum)
    if got.result == 42:
        return True, "It answers in the right form."
    return False, "It answers in the right form, but got a simple sum wrong."


async def _check_visuals(choice: Chosen) -> tuple[bool, str]:
    return await _check_form(choice, "visuals")


async def _check_helpers(choice: Chosen) -> tuple[bool, str]:
    return await _check_form(choice, "helpers")


async def _check_pictures(choice: Chosen) -> tuple[bool, str]:
    from PIL import Image, ImageDraw

    picture, out = Image.new("RGB", (320, 160), "white"), io.BytesIO()
    ImageDraw.Draw(picture).text((110, 50), "47", fill="black", font_size=64)
    picture.save(out, "PNG")
    url = f"data:image/png;base64,{base64.b64encode(out.getvalue()).decode()}"
    parts = [
        {"type": "text", "text": "Which number is in this picture?"},
        {"type": "image_url", "image_url": {"url": url}},
    ]
    got = await _structured(choice, "pictures", [("user", parts)], Seen)
    if "47" in f"{got.title} {got.description}":
        return True, "It sees pictures and answers in the right form."
    return False, "It answers, but read a simple picture wrong."


async def _check_speech(choice: Chosen) -> tuple[bool, str]:
    from app import tts

    if tts.available():
        async with tts._lock:
            words = "Find my notes from Monday."
            audio = await asyncio.to_thread(tts._speak, words, tts.OFFERED[0][0], 1.0)
        heard = (await hear(choice, audio, "speech.wav", "audio/wav"))[:80]
        if "monday" in heard.lower():
            return True, f"It heard “{heard}”"
        return False, f"It answers, but heard “{heard}” in place of “{words}”"
    sound = io.BytesIO()
    with wave.open(sound, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(16000)
        w.writeframes(bytes(32000))
    await hear(choice, sound.getvalue(), "speech.wav", "audio/wav")
    return True, "It answers. Try it with the microphone: no voice is installed here to test with."


CHECKS = {
    "answers": _check_answers,
    "visuals": _check_visuals,
    "helpers": _check_helpers,
    "pictures": _check_pictures,
    "speech": _check_speech,
}
