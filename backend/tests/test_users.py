"""Accounts: who gets in, and that nobody reaches another person's data."""

import asyncio
import hashlib
import io
import json
import uuid
import zipfile
from contextlib import asynccontextmanager
from types import SimpleNamespace

import httpx
import psycopg
import pytest
from sqlalchemy import select

from app import account_export, auth, users
from app.config import settings
from app.db import Session
from app.main import app
from app.models import (
    Base,
    Board,
    BoardSnapshot,
    Chunk,
    Conversation,
    ConversationDocument,
    Document,
    Flashcard,
    LearnerProfile,
    LlmCall,
    LoginSession,
    Message,
    NeedChoice,
    Observation,
    OwnKey,
    OwnKeyCall,
    SavedScene,
    User,
)

pytestmark = pytest.mark.real_login
PASSWORD = "correct horse"


def forget_tries():
    """Tests log in from this computer's address, so its count would carry over between them."""
    dsn = settings.database_url.replace("postgresql+asyncpg://", "postgresql://")
    with psycopg.connect(dsn, autocommit=True) as db:
        db.execute("DELETE FROM login_tries")


@pytest.fixture(autouse=True)
def no_waiting_between_tests():
    forget_tries()
    yield
    forget_tries()


def test_a_password_saved_by_hashlib_still_works():
    """Accounts made before `cryptography` did the hashing keep their passwords."""
    salt = b"0123456789abcdef"
    old = hashlib.scrypt(b"p\xc3\xa4ss", salt=salt, n=2**15, r=8, p=3, maxmem=2**26).hex()
    assert auth.password_matches("p\u00e4ss", f"{salt.hex()}${old}")
    assert not auth.password_matches("pass", f"{salt.hex()}${old}")


@pytest.fixture
def the_owner_is_taken(monkeypatch):
    """These tests must never claim the real owner's account in the shared database."""

    async def taken(db):
        return False

    monkeypatch.setattr(auth, "_no_owner_yet", taken)


def browser() -> httpx.AsyncClient:
    return httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://t")


async def signed_up(name: str) -> httpx.AsyncClient:
    c = browser()
    r = await c.post("/api/auth/signup", json={"username": name, "password": PASSWORD})
    assert r.status_code == 201, r.text
    return c


async def id_of(name: str) -> uuid.UUID:
    async with Session() as db:
        found = await db.scalar(select(User.id).where(User.username == name))
    assert found
    return found


@asynccontextmanager
async def socket(who: httpx.AsyncClient | None = None):
    """The chat socket in this test's own event loop (starlette's test client starts another)."""
    to_app, from_app = asyncio.Queue(), asyncio.Queue()
    to_app.put_nowait({"type": "websocket.connect"})
    cookie = f"{auth.COOKIE}={who.cookies[auth.COOKIE]}" if who else ""
    scope = {
        "type": "websocket", "path": "/ws", "raw_path": b"/ws", "query_string": b"",
        "headers": [(b"cookie", cookie.encode())], "client": ("127.0.0.1", 1), "subprotocols": [],
    }  # fmt: skip
    running = asyncio.create_task(app(scope, to_app.get, from_app.put))

    async def say(message: dict) -> None:
        await to_app.put({"type": "websocket.receive", "text": json.dumps(message)})

    async def hear() -> dict:
        return await asyncio.wait_for(from_app.get(), 20)

    yield say, hear
    await to_app.put({"type": "websocket.disconnect", "code": 1000})
    await asyncio.wait_for(running, 20)


# ---- getting in -----------------------------------------------------------------------------


async def test_every_route_needs_a_login_unless_it_is_listed():
    checked = 0
    async with browser() as c:
        for path, methods in app.openapi()["paths"].items():
            for method in methods:
                url = path.replace("{name}", "x")
                while "{" in url:
                    url = url[: url.index("{")] + str(uuid.uuid4()) + url[url.index("}") + 1 :]
                if url in auth.PUBLIC or (method.upper(), url) in auth.LOCAL_TOOLS:
                    continue
                assert (await c.request(method, url)).status_code == 401, (method, path)
                checked += 1
        assert (await c.get("/openapi.json")).status_code == 401
    assert checked > 45


async def test_the_exception_for_local_tools_is_not_open_to_pages_or_phones():
    async with browser() as c:
        assert (await c.post("/api/scenes", json={})).status_code == 422  # let in, then refused
        for headers in ({"origin": "http://localhost:5173"}, {"x-forwarded-for": "127.0.0.1"}):
            assert (await c.post("/api/scenes", json={}, headers=headers)).status_code == 401
        assert (await c.get("/api/scenes")).status_code == 401  # adding only, never reading


async def test_sign_up_log_out_and_log_in(the_owner_is_taken):
    c = await signed_up("zz-test-anna")
    assert (await c.get("/api/auth/me")).json() == {"username": "zz-test-anna", "owner": False}
    token = c.cookies[auth.COOKIE]
    async with Session() as db:
        user = await db.get(User, await id_of("zz-test-anna"))
        assert user and PASSWORD not in user.password_hash
        assert await db.get(LoginSession, token) is None  # only the hash is stored

    await c.post("/api/auth/logout")
    old = httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url="http://t", cookies={auth.COOKIE: token}
    )
    assert (await old.get("/api/conversations")).status_code == 401  # a copied cookie is dead too

    r = await c.post("/api/auth/login", json={"username": "ZZ-Test-Anna ", "password": PASSWORD})
    cookie = r.headers["set-cookie"].lower()
    assert r.status_code == 200 and "httponly" in cookie and "samesite=lax" in cookie
    assert "secure" not in cookie  # plain http on the Wi-Fi
    assert (await c.get("/api/conversations")).json() == []

    again = await browser().post(
        "/api/auth/signup", json={"username": "zz-test-ANNA", "password": PASSWORD}
    )
    assert again.status_code == 409


async def test_guessing_is_slowed_down_and_a_name_is_not_given_away(the_owner_is_taken):
    await signed_up("zz-test-gwen")
    c = browser()
    forget_tries()
    seen = set()
    for i in range(auth.TRIES):
        name = "zz-test-gwen" if i % 2 else "zz-test-nobody"
        r = await c.post("/api/auth/login", json={"username": name, "password": "wrong"})
        seen.add((r.status_code, r.text))
    assert len(seen) == 1 and seen.pop()[0] == 403
    right = {"username": "zz-test-gwen", "password": PASSWORD}
    assert (await c.post("/api/auth/login", json=right)).status_code == 429


async def test_an_account_nobody_claimed_cannot_be_logged_into():
    async with Session() as db:
        db.add(User(username="zz-test-empty"))
        await db.commit()
    for password in ("", "wrong"):
        r = await browser().post(
            "/api/auth/login", json={"username": "zz-test-empty", "password": password}
        )
        assert r.status_code == 403


async def test_a_new_password_logs_other_devices_out(the_owner_is_taken):
    here = await signed_up("zz-test-pia")
    there = browser()
    await there.post("/api/auth/login", json={"username": "zz-test-pia", "password": PASSWORD})
    wrong = {"current": "nope", "new": "battery staple"}
    assert (await here.put("/api/auth/password", json=wrong)).status_code == 403
    right = {"current": PASSWORD, "new": "battery staple"}
    assert (await here.put("/api/auth/password", json=right)).status_code == 204
    assert (await here.get("/api/profile")).status_code == 200
    assert (await there.get("/api/profile")).status_code == 401


async def test_the_first_account_takes_over_the_old_data_but_only_on_this_computer(monkeypatch):
    """Claims a stand-in for the owner's row, never the real one."""
    stand_in = uuid.uuid4()
    monkeypatch.setattr(auth, "OWNER_ID", stand_in)
    async with Session() as db:
        db.add(User(id=stand_in))
        await db.flush()
        with users.acting_as(stand_in):
            db.add(Conversation(title="made before accounts"))
            await db.commit()
    try:
        assert (await browser().get("/api/auth/me")).json()["first"] is True
        body = {"username": "zz-test-first", "password": PASSWORD}
        # a phone, and a phone that claims to be this computer: Vite adds the real address last
        for address in ("192.168.1.7", "127.0.0.1, 192.168.1.7"):
            monkeypatch.setattr("app.devices.lan_allowed", lambda: True)
            r = await browser().post(
                "/api/auth/signup", json=body, headers={"x-forwarded-for": address}
            )
            assert r.status_code == 403, address
        c = browser()
        r = await c.post("/api/auth/signup", json=body)
        assert r.status_code == 201 and r.json()["owner"] is True
        assert await id_of("zz-test-first") == stand_in
        second = await browser().post(
            "/api/auth/signup", json={"username": "zz-test-second", "password": PASSWORD}
        )
        assert second.json()["owner"] is False
    finally:
        async with Session() as db:
            await db.delete(await db.get(User, stand_in))
            await db.commit()


# ---- one person's data ----------------------------------------------------------------------


@pytest.fixture
async def anna(the_owner_is_taken):
    """Anna, with one of everything."""
    c = await signed_up(f"zz-test-{uuid.uuid4().hex[:8]}")
    name = (await c.get("/api/auth/me")).json()["username"]
    user = await id_of(name)
    with users.acting_as(user):
        async with Session() as db:
            chat = Conversation(title="Anna's chat")
            file = Document(kind="text", title="Anna's notes", source="n.txt", status="ready")
            scene = SavedScene(title="Anna's scene", digest="zz", scene={"metadata": {}})
            db.add_all([chat, file, scene])
            await db.flush()
            answer = Message(
                conversation_id=chat.id, role="assistant", content="secret", cards=[], lesson={}
            )
            board = Board(conversation_id=chat.id, title="Anna's board", doc={"blocks": []})
            passage = Chunk(
                document_id=file.id,
                ordinal=0,
                text="annasecret",
                token_count=1,
                embedding=[1] * 768,
            )
            link = ConversationDocument(conversation_id=chat.id, document_id=file.id)
            db.add_all([answer, board, passage, link])
            await db.flush()
            snap = BoardSnapshot(board_id=board.id, reason="manual", doc={"blocks": []})
            card = Flashcard(board_id=board.id, block_id="b", front="f", back="b")
            db.add_all([snap, card, Observation(kind="quiz", detail="x", conversation_id=chat.id)])
            await db.commit()
    await c.put("/api/profile", json={"name": "Anna"})
    return SimpleNamespace(
        c=c, name=name, id=user, chat=chat.id, file=file.id, scene=scene.id, answer=answer.id,
        board=board.id, passage=passage.id, snap=snap.id, card=card.id,
    )  # fmt: skip


@pytest.fixture
async def ben(the_owner_is_taken):
    return await signed_up(f"zz-test-{uuid.uuid4().hex[:8]}")


async def test_what_anna_can_open_ben_gets_404_for(anna, ben):
    a = anna
    for url in (
        f"/api/conversations/{a.chat}/messages",
        f"/api/conversations/{a.chat}/documents",
        f"/api/boards/{a.board}",
        f"/api/boards/{a.board}/snapshots/{a.snap}",
        f"/api/chunks/{a.passage}",
        f"/api/scenes/{a.scene}",
    ):
        assert (await a.c.get(url)).status_code == 200, url
        assert (await ben.get(url)).status_code == 404, url
    lists = (
        "/api/conversations", "/api/boards", "/api/documents", "/api/library", "/api/scenes",
        "/api/review/due", f"/api/boards/{a.board}/snapshots",
    )  # fmt: skip
    for url in lists:
        assert len((await a.c.get(url)).json()) == 1, url
        assert (await ben.get(url)).json() == [], url
    assert (await a.c.get("/api/review/count")).json() == {"due": 1, "total": 1}
    assert (await ben.get("/api/review/count")).json() == {"due": 0, "total": 0}
    assert (await ben.get("/api/profile")).json()["name"] == ""


async def test_ben_cannot_change_or_delete_what_is_annas(anna, ben):
    a = anna
    empty = {"schemaVersion": 1, "view": {"x": 0, "y": 0, "zoom": 1}, "blocks": [], "edges": []}
    due = {"state": {}, "due": "2030-01-01T00:00:00Z"}
    for method, url, body in (
        ("PUT", f"/api/conversations/{a.chat}/pin", {"pinned": True}),
        ("PUT", f"/api/conversations/{a.chat}/seen", None),
        ("PUT", f"/api/messages/{a.answer}/feedback", {"vote": "down"}),
        ("PUT", f"/api/messages/{a.answer}/cards", {"cards": [{"x": 1}]}),
        ("PUT", f"/api/boards/{a.board}", {"version": 1, "doc": empty}),
        ("POST", f"/api/boards/{a.board}/snapshots", {"reason": "manual", "doc": empty}),
        ("POST", f"/api/boards/{a.board}/export", None),
        ("POST", f"/api/conversations/{a.chat}/board", None),
        ("PUT", f"/api/review/{a.card}", due),
        ("DELETE", f"/api/documents/{a.file}", None),
    ):
        assert (await ben.request(method, url, json=body)).status_code == 404, url
    for url in (
        f"/api/boards/{a.board}",
        f"/api/scenes/{a.scene}",
        f"/api/conversations/{a.chat}/documents/{a.file}",
    ):
        await ben.delete(url)  # these answer 204 for things that do not exist
    assert (await a.c.get(f"/api/boards/{a.board}")).json()["version"] == 1
    assert (await a.c.get(f"/api/scenes/{a.scene}")).status_code == 200
    assert len((await a.c.get(f"/api/conversations/{a.chat}/documents")).json()) == 1
    [message] = (await a.c.get(f"/api/conversations/{a.chat}/messages")).json()
    assert message["feedback"] is None and message["cards"] == []


async def test_annas_file_cannot_be_pulled_into_bens_chat(anna, ben):
    chat = (await ben.post("/api/conversations")).json()["id"]
    r = await ben.put(f"/api/conversations/{chat}/documents/{anna.file}")
    assert r.status_code == 404
    board = (await ben.post("/api/boards", json={"title": "B"})).json()
    block = {
        "id": "m1", "type": "material", "x": 0, "y": 0, "w": 200, "h": 100,
        "data": {"document_id": str(anna.file), "title": "x"},
    }  # fmt: skip
    doc = {**board["doc"], "blocks": [block]}
    r = await ben.put(f"/api/boards/{board['id']}", json={"version": 1, "doc": doc})
    assert r.status_code == 422 and "not in the library" in r.text


async def test_search_and_the_tutors_memory_stay_with_one_person(anna, monkeypatch):
    from app import memory, scene_library
    from app.rag import search

    async def vector(text):
        return [1.0] * 768

    monkeypatch.setattr(search, "embed_query", vector)
    other = uuid.uuid4()
    async with Session() as db:
        db.add(User(id=other, username=f"zz-test-{other.hex[:8]}"))
        await db.commit()
    for user, hits in ((anna.id, 1), (other, 0), (anna.id, 1)):  # a cached query must not mix them
        with users.acting_as(user):
            async with Session() as db:
                assert len(await search.search(db, ["annasecret"])) == hits
                assert len(await search.search(db, ["annasecret"], only=[anna.file])) == hits
            assert ("Anna" in await memory.profile_summary()) == bool(hits)
            assert bool(await scene_library.find("anna scene")) == bool(hits)


async def test_the_chat_socket_needs_a_login_and_keeps_to_its_user(anna, ben, monkeypatch):
    from app import chat

    turns = []

    async def answer(graph, conversation_id, content, history, emit, images, board, focus, stop):
        turns.append((conversation_id, history, board, focus))
        return SimpleNamespace(
            text="ok", sources=[], activity=[], lesson=None, cards=[], provider="p", model="m",
            fallback_used=False,
        )  # fmt: skip

    monkeypatch.setattr(chat, "run_turn", answer)
    app.state.graph = None
    async with socket() as (_, hear):
        assert (await hear())["type"] == "websocket.close"
    async with socket(ben) as (say, hear):
        assert (await hear())["type"] == "websocket.accept"
        ask = {"type": "user_message", "content": "hi"}
        await say({**ask, "conversation_id": str(anna.chat), "documents": [str(anna.file)]})
        started, done = json.loads((await hear())["text"]), json.loads((await hear())["text"])
        assert done["type"] == "message_done"
        assert started["id"] != str(anna.chat)  # a new chat of Ben's own
        assert turns[0][1:] == ([], None, [])  # no history, board or file of Anna's
        await say({**ask, "board_id": str(anna.board)})
        assert "does not exist" in (await hear())["text"]
        await ben.post("/api/auth/logout")
        await say(ask)
        assert (await hear())["type"] == "websocket.close"
    assert len(turns) == 1


async def test_a_file_the_tutor_made_opens_only_for_its_user(anna, ben, monkeypatch, tmp_path):
    from app import skills

    monkeypatch.setattr(skills, "EXPORTS_DIR", tmp_path)
    for folder in (skills.exports_dir(anna.id) / ("a" * 12), tmp_path / ("b" * 12)):
        folder.mkdir(parents=True)
        (folder / "x.txt").write_text("hello")
    url = f"/api/files/{'a' * 12}/x.txt"
    assert (await anna.c.get(url)).text == "hello"
    assert (await ben.get(url)).status_code == 404
    old = f"/api/files/{'b' * 12}/x.txt"  # from before accounts: the owner's
    assert (await anna.c.get(old)).status_code == 404
    monkeypatch.setattr("app.cards.OWNER_ID", anna.id)
    assert (await anna.c.get(old)).text == "hello"


async def test_the_export_has_everything_of_one_person_and_nothing_of_another(
    anna, ben, monkeypatch, tmp_path
):
    from app import documents, skills

    monkeypatch.setattr(documents, "UPLOAD_DIR", tmp_path / "up")
    monkeypatch.setattr(skills, "EXPORTS_DIR", tmp_path / "ex")
    for folder, name in (
        (tmp_path / "up" / str(anna.file), "original.txt"),
        (skills.exports_dir(anna.id) / ("a" * 12), "x.txt"),
    ):
        folder.mkdir(parents=True)
        (folder / name).write_text("annasecret file")
    call = {"task": "t", "provider": "p", "model": "m", "input": "annasecret", "latency_ms": 1}
    async with Session() as db:
        db.add(LlmCall(user_id=anna.id, **call))
        key = OwnKey(
            id=uuid.uuid4(), user_id=anna.id, name="annasecret", address="https://a", secret=b"shut"
        )
        db.add(key)
        await db.flush()
        db.add(OwnKeyCall(key_id=key.id))
        db.add(NeedChoice(user_id=anna.id, need="answers", key_id=key.id, model="m"))
        await db.commit()

    async def export(who):
        r = await who.get("/api/auth/export")
        assert r.status_code == 200 and int(r.headers["content-length"]) == len(r.content)
        z = zipfile.ZipFile(io.BytesIO(r.content))
        return {n: z.read(n).decode() for n in z.namelist()}

    hers, his = await export(anna.c), await export(ben)
    for model in account_export.TABLES:
        if model is not LearnerProfile:
            assert json.loads(hers[f"data/{model.__tablename__}.json"]), model
        assert len(json.loads(his[f"data/{model.__tablename__}.json"])) <= (
            model is LearnerProfile
        ), model
    assert sum(text == "annasecret file" for text in hers.values()) == 2
    for secret in (str(anna.id), "annasecret", "anna scene"):
        assert not any(secret in text for text in his.values())
    async with Session() as db:
        stored = (await db.get(User, anna.id)).password_hash
    assert not any(stored in text or "embedding" in text for text in hers.values())
    assert "shut" not in hers["data/own_keys.json"]


def test_a_new_table_is_exported_or_left_out_on_purpose():
    exported = {model.__tablename__ for model in account_export.TABLES}
    left_out = {"users", "login_sessions", "login_tries", "token_spend", "model_use"}
    assert exported | left_out == set(Base.metadata.tables)


async def test_only_the_owner_reaches_this_computer(anna, monkeypatch, read_file):
    for method, url in (("GET", "/api/devices"), ("GET", "/api/backups"), ("POST", "/api/backups")):
        assert (await anna.c.request(method, url)).status_code == 403
    from app.rag import ingest

    went = []

    def read(url, public_only=False):
        went.append(public_only)
        raise ValueError("stop here")

    monkeypatch.setattr(ingest, "parse_url", read)
    for owner in (uuid.uuid4(), anna.id):
        monkeypatch.setattr(ingest, "OWNER_ID", owner)
        r = await anna.c.post("/api/documents", data={"url": "http://192.168.1.1/admin"})
        await read_file(r.json()["id"])  # a worker, not anna's own request
    assert went == [True, False]


async def test_deleting_an_account_removes_everything_and_nobody_elses(
    anna, ben, monkeypatch, tmp_path
):
    from app import documents, skills

    monkeypatch.setattr(documents, "UPLOAD_DIR", tmp_path / "up")
    monkeypatch.setattr(skills, "EXPORTS_DIR", tmp_path / "ex")
    mine, made = tmp_path / "up" / str(anna.file), skills.exports_dir(anna.id)
    for folder in (mine, made, tmp_path / "up" / "other"):
        folder.mkdir(parents=True)
    forgotten = []

    async def forget(thread):
        forgotten.append(thread)

    saver = SimpleNamespace(adelete_thread=forget)
    app.state.graph = SimpleNamespace(checkpointer=saver)
    await ben.post("/api/conversations")
    assert (await anna.c.post("/api/auth/delete", json={"password": "wrong"})).status_code == 403
    assert (await anna.c.post("/api/auth/delete", json={"password": PASSWORD})).status_code == 204
    assert (await anna.c.get("/api/profile")).status_code == 401
    assert forgotten == [str(anna.chat)] and not mine.exists() and not made.exists()
    assert (tmp_path / "up" / "other").exists()
    with users.acting_as(anna.id):
        async with Session() as db:
            for model in (Conversation, Message, Document, Board, SavedScene, Observation, Chunk):
                assert (await db.scalars(select(model))).first() is None
    assert (await ben.get("/api/profile")).status_code == 200


async def test_work_for_no_one_fails_instead_of_seeing_everything(monkeypatch):
    from contextvars import ContextVar

    monkeypatch.setattr(users, "_user", ContextVar("user", default=None))
    for model in (Conversation, Message, Chunk, Flashcard):
        async with Session() as db:
            with pytest.raises(RuntimeError, match="no user"):
                await db.scalars(select(model))
