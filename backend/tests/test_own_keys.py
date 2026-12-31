"""People's own API keys: whose they are, where they go, and that nobody ever sees them again.

Every key and company here is made up; no test reaches the internet.
"""

import json
import logging
import uuid

import httpx
import pytest
from langchain_core.messages import HumanMessage, SystemMessage
from pydantic import BaseModel
from sqlalchemy import select, text

from app import account_export, llm, own_keys, own_net, voice
from app.config import settings
from app.db import Session, engine
from app.llm import StreamResult, complete_structured, stream_chat
from app.main import app
from app.models import LlmCall, NeedChoice, OwnKey, OwnKeyCall, User
from app.own_net import KeyStop
from app.users import acting_as, current_id

SECRET = "sk-made-up-0123456789"
OTHER = {"company": "Other", "address": "https://ai.example.com/v1", "name": "Mine", "key": SECRET}


@pytest.fixture
async def two_people():
    """Two new accounts that agreed. The tests' own account stays without keys."""
    ids = [uuid.uuid4(), uuid.uuid4()]
    async with Session() as db:
        db.add_all(
            [User(id=i, username=f"zz-test-{i.hex[:12]}", privacy_page=own_keys.PAGE) for i in ids]
        )
        await db.commit()
    yield ids
    async with engine.begin() as db:
        await db.execute(text("DELETE FROM users WHERE id = ANY(:ids)"), {"ids": ids})


@pytest.fixture
async def anna(two_people, monkeypatch):
    """A browser signed in as the first of them. `anna.become(id)` signs in as another."""
    from app import auth

    who = {"id": two_people[0]}

    async def user(conn):
        return who["id"]

    monkeypatch.setattr(auth, "session_user", user)
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url="http://t"
    ) as browser:
        browser.become = lambda person: who.update(id=person)  # ty: ignore[unresolved-attribute]
        with acting_as(two_people[0]):
            yield browser


class Company:
    """A pretend company: remembers what reached it and answers what it is told to."""

    def __init__(self) -> None:
        self.asked: list[httpx.Request] = []
        self.reply = lambda request: httpx.Response(200, json=answer("hello"))

    async def handle(self, request: httpx.Request) -> httpx.Response:
        await request.aread()
        self.asked.append(request)
        return self.reply(request)

    @property
    def bodies(self) -> list[dict]:
        return [json.loads(r.content) for r in self.asked]


@pytest.fixture
def company(monkeypatch):
    made = Company()

    async def lookup(host, port):
        return ["93.184.216.34"]

    monkeypatch.setattr(own_net, "lookup", lookup)
    monkeypatch.setattr(own_net, "connection", lambda: httpx.MockTransport(made.handle))
    return made


def answer(content: str | None = None, call: tuple[str, dict] | None = None) -> dict:
    message: dict = {"role": "assistant", "content": content}
    if call:
        function = {"name": call[0], "arguments": json.dumps(call[1])}
        message["tool_calls"] = [{"id": "1", "type": "function", "function": function}]
    usage = {"prompt_tokens": 5, "completion_tokens": 3, "total_tokens": 8}
    choice = {"index": 0, "finish_reason": "stop", "message": message}
    return {"id": "x", "object": "chat.completion", "created": 1, "model": "m",
            "choices": [choice], "usage": usage}  # fmt: skip


def streamed(*deltas: dict) -> httpx.Response:
    lines = [
        {"id": "x", "object": "chat.completion.chunk", "created": 1, "model": "m",
         "choices": [{"index": 0, "delta": d, "finish_reason": None}]}
        for d in deltas
    ]  # fmt: skip
    body = "".join(f"data: {json.dumps(x)}\n\n" for x in lines) + "data: [DONE]\n\n"
    return httpx.Response(200, headers={"content-type": "text/event-stream"}, content=body)


async def added(browser, need: str | None = None, model="big-1", **changes) -> str:
    r = await browser.post("/api/keys", json=OTHER | changes)
    assert r.status_code == 201, r.text
    key_id = next(k["id"] for k in r.json()["keys"] if k["name"] == (OTHER | changes)["name"])
    if need:
        r = await browser.put(f"/api/needs/{need}", json={"key_id": key_id, "model": model})
        assert r.status_code == 200, r.text
    return key_id


async def said(task="tutor_agent", build=None, **kw) -> StreamResult:
    result = StreamResult()
    [_ async for _ in stream_chat(task, [HumanMessage("hi")], result, build=build, **kw)]
    return result


def shared(route):
    from langchain_core.language_models.fake_chat_models import GenericFakeChatModel
    from langchain_core.messages import AIMessage

    assert route.key_id is None, "an own key must never reach the shared models' code"
    return GenericFakeChatModel(messages=iter([AIMessage("from the shared model")]))


# ---- one page, and no key in it ---------------------------------------------------------------


async def test_a_key_can_be_added_limited_replaced_and_removed_and_is_never_shown(anna, company):
    key_id = await added(anna, "answers")
    page = (await anna.get("/api/keys")).json()
    assert page["keys"] == [
        {"id": key_id, "name": "Mine", "company": None, "host": "ai.example.com",
         "day_limit": 100, "used": 0, "readable": True}
    ]  # fmt: skip
    assert page["choices"] == {"answers": {"key_id": key_id, "model": "big-1"}}
    changes = [
        await anna.put(f"/api/keys/{key_id}/limit", json={"day_limit": None}),
        await anna.put(f"/api/keys/{key_id}", json={"key": f" {SECRET}-new\n"}),
        await anna.get("/api/auth/export"),
    ]
    assert changes[0].json()["keys"][0]["day_limit"] is None
    assert (await own_keys.take(uuid.UUID(key_id))).secret == f"{SECRET}-new"
    assert all(r.status_code == 200 and SECRET not in r.text for r in changes)
    gone = (await anna.delete(f"/api/keys/{key_id}")).json()
    assert gone["keys"] == [] and gone["choices"] == {}  # that need is shared again


@pytest.mark.parametrize(
    "body",
    [
        {"key": SECRET},  # something is missing: FastAPI would answer with the whole body
        {"company": "Groq", "key": [SECRET]},
        {"company": "Groq", "key": f"{SECRET} {SECRET}"},
        {"company": "Groq", "key": SECRET * 200},
        {"company": "Groq", "key": SECRET, "name": "x" * 90},
        {"company": "Groq", "key": SECRET, "name": "<b>"},
        {"company": "Other", "key": SECRET, "address": f"https://{SECRET}@example.com"},
        SECRET,
    ],
)
async def test_a_refused_form_does_not_repeat_the_key(anna, body):
    r = await anna.post("/api/keys", json=body)
    assert r.status_code == 422 and SECRET not in r.text and isinstance(r.json()["detail"], str)
    r = await anna.put(f"/api/keys/{uuid.uuid4()}", json=body)
    assert r.status_code in (404, 422) and SECRET not in r.text


async def test_two_keys_cannot_share_a_name_and_there_is_an_end(anna, company, monkeypatch):
    await added(anna)
    assert (await anna.post("/api/keys", json=OTHER | {"name": "mine"})).status_code == 409
    monkeypatch.setattr(own_keys, "MOST_KEYS", 1)
    assert (await anna.post("/api/keys", json=OTHER | {"name": "Two"})).status_code == 409


async def test_a_company_without_speech_is_not_offered_for_it(anna):
    key_id = await added(anna, company="Claude", name="Claude")
    body = {"key_id": key_id, "model": "x"}
    assert (await anna.put("/api/needs/speech", json=body)).status_code == 422
    assert (await anna.put("/api/needs/nonsense", json=body)).status_code == 404


def test_every_task_that_calls_a_model_belongs_to_one_need():
    tasks = [task for tasks in own_keys.NEEDS.values() for task in tasks]
    assert sorted(tasks) == sorted(llm.ROUTES) and set(own_keys.CHECKS) == set(own_keys.NEEDS)


# ---- encryption -------------------------------------------------------------------------------


async def test_the_database_holds_no_readable_key_and_a_moved_row_stays_shut(
    anna, company, two_people
):
    key_id = uuid.UUID(await added(anna))
    async with engine.connect() as db:
        rows = (
            await db.execute(text("SELECT own_keys::text, encode(secret, 'escape') FROM own_keys"))
        ).all()
    assert rows and SECRET not in str(rows)
    async with Session() as db:
        key = await db.get(OwnKey, key_id)
    assert key and SECRET not in repr(key) + repr(vars(key))
    assert own_keys.unlock(key.secret, key.user_id, key_id, key.address) == SECRET
    for user, row, address in (
        (two_people[1], key_id, key.address),
        (key.user_id, uuid.uuid4(), key.address),
        (key.user_id, key_id, "https://thief.example.com"),
    ):
        with pytest.raises(KeyStop):
            own_keys.unlock(key.secret, user, row, address)


async def test_a_lost_encryption_file_breaks_only_the_saved_keys(anna, company, monkeypatch):
    key_id = await added(anna, "answers")
    own_keys._file().unlink()
    page = await anna.get("/api/keys")
    assert page.status_code == 200 and page.json()["keys"][0]["readable"] is False
    assert not own_keys._file().exists()  # looking must not make a new one
    result = await said(build=shared)
    assert result.text == "from the shared model" and "Paste it again" in result.errors[0]
    assert (await anna.put(f"/api/keys/{key_id}", json={"key": SECRET})).json()["keys"][0][
        "readable"
    ]


def test_two_processes_that_start_together_use_one_file(monkeypatch):
    first = own_keys._file_key(make=True)
    monkeypatch.setattr(type(own_keys._file()), "exists", lambda self: False)  # the race
    assert own_keys._file_key(make=True) == first
    assert len(list(own_keys._file().parent.glob("own-keys.key*"))) == 1


# ---- one account never uses another's ---------------------------------------------------------


async def test_another_account_cannot_see_use_change_or_remove_a_key(anna, company, two_people):
    key_id = await added(anna, "answers")
    await added(anna, "speech", name="Voice")
    ben = two_people[1]
    anna.become(ben)
    page = (await anna.get("/api/keys")).json()
    assert page["keys"] == [] and page["choices"] == {}
    for r in (
        await anna.put(f"/api/keys/{key_id}", json={"key": SECRET}),
        await anna.put(f"/api/keys/{key_id}/limit", json={"day_limit": 5}),
        await anna.delete(f"/api/keys/{key_id}"),
        await anna.put("/api/needs/answers", json={"key_id": key_id, "model": "m"}),
    ):
        assert r.status_code == 404
    assert (await anna.post("/api/needs/answers/check")).status_code == 409
    with acting_as(ben):
        with pytest.raises(KeyStop):
            await own_keys.take(uuid.UUID(key_id))
        # even a choice that was written past the app does not open it
        async with engine.begin() as db:
            await db.execute(
                text("INSERT INTO need_choices VALUES (:u, 'answers', :k, 'm')"),
                {"u": ben, "k": key_id},
            )
        assert await own_keys.chosen("answers") is None
        assert (await said(build=shared)).text == "from the shared model"
        async with Session() as db:
            for table in (OwnKey, OwnKeyCall):
                assert not list(await db.scalars(select(table)))
        rows = await account_export._tables()
    assert rows["own_keys"] == [] and company.asked == []


async def test_a_failing_key_of_one_account_does_not_rest_the_others(anna, company, two_people):
    await added(anna, "answers")
    company.reply = lambda request: httpx.Response(401, json={"error": "no"})
    assert (await said(build=shared)).fallback_used
    assert (await said(build=shared)).text and len(company.asked) == 1  # it rests, for its owner
    anna.become(two_people[1])
    with acting_as(two_people[1]):
        await added(anna, "answers")
        await said(build=shared)
    assert len(company.asked) == 2
    assert all(route.key_id for route in llm._resting)


async def test_the_owner_does_not_see_what_others_do_with_their_own_keys(anna, two_people):
    from app import profile
    from app.users import OWNER_ID

    name = f"zz-{uuid.uuid4().hex[:8]}"
    common = {"task": "t", "provider": "other", "input": [], "latency_ms": 1}
    async with Session() as db:
        db.add(LlmCall(**common, model=f"{name}-own", own_key=True))
        db.add(LlmCall(**common, model=f"{name}-shared"))
        await db.commit()
    with acting_as(OWNER_ID):
        models = [row["model"] for row in await profile.usage()]
    assert f"{name}-shared" in models and f"{name}-own" not in models
    assert f"{name}-own" in [row["model"] for row in await profile.usage()]


# ---- the agreement and the limit --------------------------------------------------------------


async def test_nothing_goes_out_before_the_page_is_agreed_to_or_after_it_is_taken_back(
    anna, company
):
    await added(anna, "answers")
    assert (await anna.put("/api/keys/agreement", json={"page": 99})).status_code == 409
    page = (await anna.put("/api/keys/agreement", json={"page": None})).json()
    assert page["agreed"] is False and len(page["keys"]) == 1  # paused, not lost
    assert (await said(build=shared)).fallback_used is False
    assert (await anna.post("/api/keys", json=OTHER | {"name": "Two"})).status_code == 403
    assert (await anna.post("/api/needs/answers/check")).status_code == 409
    assert company.asked == []
    await anna.put("/api/keys/agreement", json={"page": own_keys.PAGE})
    company.reply = lambda request: streamed({"content": "from my own"})
    assert (await said(build=shared)).text == "from my own"


async def test_the_limit_counts_every_call_and_then_the_shared_models_answer(anna, company):
    key_id = await added(anna, "answers")
    await anna.put(f"/api/keys/{key_id}/limit", json={"day_limit": 2})
    company.reply = lambda request: streamed({"content": "mine"})
    assert [(await said(build=shared)).text for _ in range(3)] == [
        "mine",
        "mine",
        "from the shared model",
    ]
    assert (await anna.get("/api/keys")).json()["keys"][0]["used"] == 2
    await anna.put(f"/api/keys/{key_id}/limit", json={"day_limit": 3})  # works at once
    assert (await said(build=shared)).text == "mine"
    async with engine.begin() as db:
        await db.execute(text("UPDATE own_key_calls SET at = at - interval '25 hours'"))
    assert (await said(build=shared)).text == "mine"
    assert (await anna.get("/api/keys")).json()["keys"][0]["used"] == 1
    for wrong in (0, -1, 2_000_000):
        r = await anna.put(f"/api/keys/{key_id}/limit", json={"day_limit": wrong})
        assert r.status_code == 422


async def test_calls_at_the_same_moment_do_not_pass_the_limit(anna, company):
    import asyncio

    key_id = await added(anna)
    await anna.put(f"/api/keys/{key_id}/limit", json={"day_limit": 3})
    takes = [own_keys.take(uuid.UUID(key_id)) for _ in range(8)]
    done = await asyncio.gather(*takes, return_exceptions=True)
    assert sum(isinstance(x, own_keys.Taken) for x in done) == 3
    assert SECRET not in repr(done)


# ---- what is sent, and what is said when it fails ----------------------------------------------


async def test_an_account_without_a_choice_gets_the_shared_routes_as_before(anna, company):
    await added(anna)  # a key alone changes nothing
    assert await llm.routes_for("tutor_agent") == list(enumerate(llm.ROUTES["tutor_agent"]))


async def test_the_key_goes_only_to_its_company_with_what_every_company_takes(anna, company):
    await added(anna, "answers")
    company.reply = lambda request: streamed({"content": "he"}, {"content": "llo"})
    result = await said(build=shared, tools=[own_keys.Sum])
    assert result.text == "hello" and result.route.provider == "other"
    (sent,) = company.asked
    assert str(sent.url) == "https://93.184.216.34/v1/chat/completions"
    assert sent.headers["host"] == "ai.example.com"
    assert sent.extensions["sni_hostname"] == "ai.example.com"
    assert sent.headers["authorization"] == f"Bearer {SECRET}"
    assert set(company.bodies[0]) == {"model", "messages", "stream", "tools"}


class Plan(BaseModel):
    title: str


async def test_structured_answers_come_back_through_a_function(anna, company):
    await added(anna, "helpers")
    company.reply = lambda request: httpx.Response(200, json=answer(call=("Plan", {"title": "A"})))
    got, route, fallback = await complete_structured("memory", [SystemMessage("x")], Plan)
    assert got == Plan(title="A") and route.key_id and not fallback
    assert company.bodies[0]["tool_choice"]["function"]["name"] == "Plan"
    schema = {"title": "Scene", "type": "object", "properties": {"n": {"type": "integer"}}}
    company.reply = lambda request: httpx.Response(200, json=answer(call=("answer", {"n": 1})))
    got, _, _ = await complete_structured("memory", [SystemMessage("x")], schema)
    assert got == {"n": 1}


async def test_claude_is_asked_without_a_forced_function(anna, company):
    await added(anna, "helpers", company="Claude")
    company.reply = lambda request: httpx.Response(200, json=answer(call=("Plan", {"title": "A"})))
    await complete_structured("memory", [SystemMessage("x")], Plan)
    assert company.bodies[0]["tool_choice"] == "auto"
    assert company.asked[0].headers["host"] == "api.anthropic.com"


async def test_groq_and_gemini_are_asked_as_with_the_shared_key(anna, company, monkeypatch):
    await added(anna, "visuals", model="openai/gpt-oss-120b", company="Groq", name="G")
    company.reply = lambda request: httpx.Response(200, json=answer('{"title": "A"}'))
    await complete_structured("lesson_scene", [SystemMessage("x")], Plan)
    body = company.bodies[0]
    assert body["reasoning_effort"] == "low" and body["response_format"]["type"] == "json_schema"
    assert company.asked[0].url.path == "/openai/v1/chat/completions"

    await added(anna, "answers", model="gemini-3.5-flash", company="Google Gemini", name="Go")
    made = []
    monkeypatch.setattr(llm, "_gemini", lambda *a: made.append(a) or shared(llm.Route("x", "y")))
    await said()
    assert made == [("gemini-3.5-flash", SECRET)]


@pytest.mark.parametrize("status", [307, 400, 401, 403, 404, 429, 500])
async def test_a_company_that_repeats_the_key_in_an_error_does_not_get_it_kept(
    anna, company, caplog, status
):
    logging.getLogger("app").propagate = True
    await added(anna, "answers")
    company.reply = lambda request: httpx.Response(
        status, headers={"location": "http://127.0.0.1/"}, text=f"wrong key {SECRET} or sk-ma***789"
    )
    with caplog.at_level(logging.DEBUG):
        result = await said(build=shared)
    assert result.text == "from the shared model" and len(company.asked) == 1  # not followed
    async with Session() as db:
        calls = list(await db.scalars(select(LlmCall).where(LlmCall.user_id == current_id())))
    assert [c.own_key for c in sorted(calls, key=lambda c: not c.own_key)] == [True, False]
    kept = str(result.errors) + str([c.error for c in calls]) + caplog.text
    assert SECRET not in kept and "sk-ma" not in kept
    assert str(502 if status == 307 else status) in result.errors[0]


async def test_a_break_in_the_middle_is_told_without_the_companys_words(anna, company):
    await added(anna, "answers")

    async def broken():
        first = {"id": "x", "object": "chat.completion.chunk", "created": 1, "model": "m",
                 "choices": [{"index": 0, "delta": {"content": "he"}}]}  # fmt: skip
        yield f"data: {json.dumps(first)}\n\n".encode()
        raise httpx.ReadError(f"lost {SECRET}")

    company.reply = lambda request: httpx.Response(
        200, headers={"content-type": "text/event-stream"}, content=broken()
    )
    with pytest.raises(RuntimeError) as e:
        await said(build=shared)
    assert SECRET not in str(e.value) and e.value.__suppress_context__


async def test_a_short_wait_is_still_understood(anna, company, monkeypatch):
    await added(anna, "answers")
    replies = [
        httpx.Response(429, text="Rate limit. Please try again in 0.01s."),
        streamed({"content": "mine"}),
    ]
    company.reply = lambda request: replies.pop(0)
    waited = []

    async def sleep(seconds):
        waited.append(seconds)

    monkeypatch.setattr(llm.asyncio, "sleep", sleep)
    assert (await said(build=shared)).text == "mine" and waited == [0.51]


async def test_an_endless_answer_is_cut_off(anna, company, monkeypatch):
    monkeypatch.setattr(own_net, "MOST", 10)
    async with own_net.client("https://ai.example.com", SECRET, 5) as client:
        with pytest.raises(httpx.ReadError):
            await client.post("/chat/completions")


# ---- addresses --------------------------------------------------------------------------------


@pytest.mark.parametrize(
    "address",
    ["http://api.example.com", "https://", "api.example.com", "", "ftp://example.com",
     "https://user:pass@example.com", "https://example.com?key=1", "https://example.com#a",
     "https://example.com?", "https://example.com:99999", "https://exa mple.com",
     "https://example.com\\@evil.com", "https://ex\u0430mple.com",
     "https://example.com/" + "a" * 600],
)  # fmt: skip
async def test_an_address_of_the_wrong_form_is_refused(anna, company, address):
    r = await anna.post("/api/keys", json=OTHER | {"address": address})
    assert r.status_code == 422 and company.asked == []


@pytest.mark.parametrize(
    "ips",
    [["127.0.0.1"], ["10.0.0.5"], ["192.168.1.1"], ["169.254.169.254"], ["100.64.0.1"],
     ["0.0.0.0"], ["224.0.0.1"], ["::1"], ["::ffff:127.0.0.1"], ["fe80::1%4"], ["fc00::1"],
     ["64:ff9b::7f00:1"], ["2002:7f00:1::1"], ["::7f00:1"], ["93.184.216.34", "10.0.0.5"], []],
)  # fmt: skip
async def test_a_name_that_leads_into_this_network_is_refused_at_every_call(
    anna, company, monkeypatch, ips
):
    await added(anna, "answers")  # public when it was saved

    async def lookup(host, port):
        return ips

    monkeypatch.setattr(own_net, "lookup", lookup)
    r = await anna.post("/api/keys", json=OTHER | {"name": "Two"})
    assert r.status_code == 422 and "public internet" in r.json()["detail"]
    assert (await said(build=shared)).text == "from the shared model" and company.asked == []


@pytest.mark.parametrize("host", ["127.0.0.1", "2130706433", "0x7f.1", "localhost", "[::1]"])
async def test_this_computer_is_refused_however_it_is_written(anna, host):
    r = await anna.post("/api/keys", json=OTHER | {"address": f"https://{host}/v1"})
    assert r.status_code == 422


# ---- speech and the check ----------------------------------------------------------------------


async def test_speech_goes_to_the_own_key_then_to_the_shared_one(anna, company, monkeypatch):
    await added(anna, "speech", model="whisper-1")
    company.reply = lambda request: httpx.Response(200, json={"text": " hello "})

    async def shared_one(*_):
        return "shared"

    monkeypatch.setattr(voice, "transcribe", shared_one)
    monkeypatch.setattr(settings, "groq_api_key", "")
    files = {"file": ("speech.webm", b"abc", "audio/webm")}
    r = await anna.post("/api/transcribe", files=files)
    assert r.json() == {"text": "hello"}
    assert company.asked[0].url.path == "/v1/audio/transcriptions"
    assert b"whisper-1" in company.asked[0].content
    company.reply = lambda request: httpx.Response(401, text=SECRET)
    r = await anna.post("/api/transcribe", files=files)
    assert r.status_code == 502 and SECRET not in r.text
    monkeypatch.setattr(settings, "groq_api_key", "x")
    assert (await anna.post("/api/transcribe", files=files)).json() == {"text": "shared"}


async def test_the_check_makes_one_call_and_says_how_it_went(anna, company, monkeypatch):
    monkeypatch.setattr("app.tts.available", lambda: False)
    key_id = await added(anna)
    for need in own_keys.NEEDS:
        await anna.put(f"/api/needs/{need}", json={"key_id": key_id, "model": "m"})

    async def check(need):
        r = await anna.post(f"/api/needs/{need}/check")
        assert r.status_code == 200 and SECRET not in r.text
        return r.json()["good"], r.json()["text"]

    call = {"index": 0, "id": "1", "type": "function",
            "function": {"name": "Sum", "arguments": '{"result": 42}'}}  # fmt: skip
    company.reply = lambda request: streamed({"tool_calls": [call]})
    assert (await check("answers"))[0]
    company.reply = lambda request: httpx.Response(200, json=answer(call=("Sum", {"result": 42})))
    assert (await check("visuals"))[0] and (await check("helpers"))[0]
    seen = ("Seen", {"title": "A number", "description": "47"})
    company.reply = lambda request: httpx.Response(200, json=answer(call=seen))
    assert (await check("pictures"))[0]
    company.reply = lambda request: httpx.Response(200, json={"text": ""})
    assert (await check("speech"))[0]
    assert len(company.asked) == 5
    company.reply = lambda request: httpx.Response(404, text=SECRET)
    good, text_ = await check("helpers")
    assert not good and "does not know the model m" in text_
    assert (await anna.get("/api/keys")).json()["keys"][0]["used"] == 6
    async with Session() as db:
        assert len(list(await db.scalars(select(NeedChoice)))) == 5
