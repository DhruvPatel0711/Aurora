"""Accounts: sign up, log in, log out, change the password, delete the account.

A session is a random token in an HttpOnly cookie; the database keeps only its hash, so a copy of
the database does not let anyone in. The first account takes over what was made before there were
accounts, so it can only be created on the computer running the tutor.
"""

import asyncio
import hashlib
import hmac
import re
import secrets
import shutil
import uuid
from datetime import UTC, datetime, timedelta

from cryptography.hazmat.primitives.kdf.scrypt import Scrypt
from fastapi import APIRouter, HTTPException, Request, Response
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field
from sqlalchemy import delete, func, select, update
from sqlalchemy.exc import IntegrityError
from starlette.requests import HTTPConnection

from app import guard
from app.db import Session
from app.models import Conversation, Document, LoginSession, LoginTry, User
from app.users import OWNER_ID, become, current_id

router = APIRouter()

COOKIE = "aurora_session"
SESSION_DAYS = 30
PUBLIC = {"/health", "/api/auth/me", "/api/auth/login", "/api/auth/signup"}
# Aurora's MCP server runs on this computer and has no account: it may add a visual and speak.
LOCAL_TOOLS = {("POST", "/api/scenes"), ("POST", "/api/tts")}

# ---- passwords ------------------------------------------------------------------------------

SCRYPT = {"n": 2**15, "r": 8, "p": 3}  # OWASP's setting for 32 MB


def _scrypt(password: str, salt: bytes) -> str:
    # the same result as hashlib.scrypt, which is about five times slower in uv's Python on Windows
    return Scrypt(salt=salt, length=64, **SCRYPT).derive(password.encode()).hex()


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    return f"{salt.hex()}${_scrypt(password, salt)}"


def password_matches(password: str, stored: str) -> bool:
    salt, _, digest = stored.partition("$")
    return hmac.compare_digest(_scrypt(password, bytes.fromhex(salt)), digest)


NOBODY = f"{'00' * 16}${'00' * 64}"  # checked when the name is unknown, so both take as long

# ---- slowing down guesses -------------------------------------------------------------------

TRIES, WINDOW = 10, 15 * 60


async def _check_tries(address: str) -> None:
    """Counted in the database, so a second server process does not give ten more tries."""
    since = func.now() - timedelta(seconds=WINDOW)
    async with Session() as db:
        await db.execute(delete(LoginTry).where(LoginTry.at < since))
        await db.commit()
        tries = await db.scalar(
            select(func.count()).select_from(LoginTry).where(LoginTry.address == address)
        )
    if (tries or 0) >= TRIES:
        raise HTTPException(429, "Too many tries. Wait 15 minutes and try again.")


async def _note_try(address: str) -> None:
    async with Session() as db:
        db.add(LoginTry(address=address))
        await db.commit()


# ---- sessions -------------------------------------------------------------------------------


def _digest(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


async def session_user(conn: HTTPConnection) -> uuid.UUID | None:
    """The user whose valid session cookie this request or socket carries."""
    token = conn.cookies.get(COOKIE)
    if not token:
        return None
    async with Session() as db:
        return await db.scalar(
            select(LoginSession.user_id).where(
                LoginSession.token_hash == _digest(token),
                LoginSession.expires_at > datetime.now(UTC),
            )
        )


async def _start_session(db, user_id: uuid.UUID, request: Request, response: Response) -> None:
    token = secrets.token_urlsafe(32)
    now = datetime.now(UTC)
    await db.execute(delete(LoginSession).where(LoginSession.expires_at < now))
    db.add(
        LoginSession(
            token_hash=_digest(token),
            user_id=user_id,
            expires_at=now + timedelta(days=SESSION_DAYS),
        )
    )
    response.set_cookie(
        COOKIE,
        token,
        max_age=SESSION_DAYS * 24 * 3600,
        httponly=True,
        samesite="lax",
        # a phone on the Wi-Fi uses plain http, where a Secure cookie would never be sent
        secure="https" in (request.url.scheme, request.headers.get("x-forwarded-proto")),
    )


def _local_tool(request: Request) -> bool:
    """A program on this computer, not a web page (browsers send an Origin with every POST) and
    not a device whose request Vite passed on."""
    return (
        (request.method, request.url.path) in LOCAL_TOOLS
        and "origin" not in request.headers
        and "x-forwarded-for" not in request.headers
        and guard.this_computer(request)
    )


async def signed_in_only(request: Request, call_next):
    """HTTP middleware: everything needs a session unless it is listed in PUBLIC."""
    user = await session_user(request)
    if user is None and _local_tool(request):
        user = OWNER_ID
    if user is not None:
        become(user)
    elif request.url.path not in PUBLIC:
        return JSONResponse({"detail": "Log in first."}, 401)
    return await call_next(request)


def owner_only() -> None:
    """Dependency for this computer's own settings: the phone switch and the backups."""
    if current_id() != OWNER_ID:
        raise HTTPException(403, "Only the owner of this computer's tutor can use this.")


# ---- routes ---------------------------------------------------------------------------------


class NewAccount(BaseModel):
    username: str = Field(pattern=r"^\s*[A-Za-z0-9._-]{3,30}\s*$")
    password: str = Field(min_length=8, max_length=200)


class Login(BaseModel):
    username: str = Field(max_length=60)
    password: str = Field(max_length=200)


class PasswordChange(BaseModel):
    current: str = Field(max_length=200)
    new: str = Field(min_length=8, max_length=200)


class PasswordOnly(BaseModel):
    password: str = Field(max_length=200)


async def _no_owner_yet(db) -> bool:
    return bool(
        await db.scalar(select(User.id).where(User.id == OWNER_ID, User.password_hash.is_(None)))
    )


def _me(user_id: uuid.UUID, username: str | None) -> dict:
    return {"username": username, "owner": user_id == OWNER_ID}


@router.get("/api/auth/me")
async def me(request: Request):
    user_id = await session_user(request)
    async with Session() as db:
        if user_id is None:
            return JSONResponse({"detail": "Log in first.", "first": await _no_owner_yet(db)}, 401)
        return _me(user_id, await db.scalar(select(User.username).where(User.id == user_id)))


@router.post("/api/auth/signup", status_code=201)
async def sign_up(body: NewAccount, request: Request, response: Response):
    address = guard.client_address(request)
    await _check_tries(address)
    await _note_try(address)  # every new account counts, so nobody can make them in bulk
    name = body.username.strip().lower()
    password_hash = await asyncio.to_thread(hash_password, body.password)
    async with Session() as db:
        try:
            if await _no_owner_yet(db):
                if not guard.this_computer(request):
                    raise HTTPException(
                        403, "Create the first account on the computer running the tutor."
                    )
                user_id = await db.scalar(
                    update(User)
                    .where(User.id == OWNER_ID, User.password_hash.is_(None))
                    .values(username=name, password_hash=password_hash)
                    .returning(User.id)
                )
                if user_id is None:  # someone else was first, a moment ago
                    raise HTTPException(409, "Try again.")
            else:
                user_id = uuid.uuid4()
                db.add(User(id=user_id, username=name, password_hash=password_hash))
                await db.flush()
        except IntegrityError as e:
            raise HTTPException(409, "That username is taken.") from e
        await _start_session(db, user_id, request, response)
        await db.commit()
    return _me(user_id, name)


@router.post("/api/auth/login")
async def log_in(body: Login, request: Request, response: Response):
    address = guard.client_address(request)
    await _check_tries(address)
    async with Session() as db:
        user = await db.scalar(select(User).where(User.username == body.username.strip().lower()))
        stored = user.password_hash if user and user.password_hash else NOBODY
        if not await asyncio.to_thread(password_matches, body.password, stored) or user is None:
            await _note_try(address)
            raise HTTPException(403, "Wrong username or password.")
        await _start_session(db, user.id, request, response)
        await db.commit()
        return _me(user.id, user.username)


@router.post("/api/auth/logout", status_code=204)
async def log_out(request: Request, response: Response):
    async with Session() as db:
        await db.execute(
            delete(LoginSession).where(
                LoginSession.token_hash == _digest(request.cookies.get(COOKIE, ""))
            )
        )
        await db.commit()
    response.delete_cookie(COOKIE)


async def _me_with_password(db, password: str, request: Request) -> User:
    """The signed-in user, once they have typed their password again."""
    address = guard.client_address(request)
    await _check_tries(address)
    user = await db.get(User, current_id())
    if user is None or not await asyncio.to_thread(
        password_matches, password, user.password_hash or NOBODY
    ):
        await _note_try(address)
        raise HTTPException(403, "That is not your password.")
    return user


@router.put("/api/auth/password", status_code=204)
async def change_password(body: PasswordChange, request: Request, response: Response):
    """A new password logs every other device out."""
    async with Session() as db:
        user = await _me_with_password(db, body.current, request)
        await set_password(db, user, body.new)
        await _start_session(db, user.id, request, response)
        await db.commit()


async def set_password(db, user: User, password: str) -> None:
    user.password_hash = await asyncio.to_thread(hash_password, password)
    await db.execute(delete(LoginSession).where(LoginSession.user_id == user.id))


@router.post("/api/auth/delete", status_code=204)
async def delete_account(body: PasswordOnly, request: Request, response: Response):
    """The account and everything in it. Daily backups keep a copy until they are replaced."""
    async with Session() as db:
        user = await _me_with_password(db, body.password, request)
        chats = list(await db.scalars(select(Conversation.id)))
        files = list(await db.scalars(select(Document.id)))
        await db.execute(delete(User).where(User.id == user.id))  # the rows go with it (cascade)
        if user.id == OWNER_ID:
            db.add(User(id=OWNER_ID))  # free again: the next account made here is the owner
        await db.commit()
    await remove_leftovers(request.app.state.graph, user.id, chats, files)
    response.delete_cookie(COOKIE)


async def remove_leftovers(
    graph, user_id: uuid.UUID, chats: list[uuid.UUID], files: list[uuid.UUID]
) -> None:
    """What the database's cascade does not reach: the agent's memory and the files on disk."""
    from app.documents import UPLOAD_DIR
    from app.skills import EXPORTS_DIR, exports_dir

    for chat in chats:
        await graph.checkpointer.adelete_thread(str(chat))
    for file in files:
        shutil.rmtree(UPLOAD_DIR / str(file), ignore_errors=True)
    shutil.rmtree(exports_dir(user_id), ignore_errors=True)
    if user_id == OWNER_ID:  # files made before there were accounts have no folder per person
        for old in EXPORTS_DIR.glob("*"):
            if re.fullmatch(r"[a-f0-9]{12}", old.name):
                shutil.rmtree(old, ignore_errors=True)
