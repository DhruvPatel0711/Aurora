"""Router tests use fake models, so they never touch the network or API quota."""

import time
import uuid

from langchain_core.language_models.fake_chat_models import GenericFakeChatModel
from langchain_core.messages import AIMessage, HumanMessage

from app import llm
from app.llm import Route, StreamResult, stream_chat


class Boom(GenericFakeChatModel):
    def _stream(self, *a, **k):
        raise RuntimeError("provider down")


def fake_ok(text: str):
    return GenericFakeChatModel(messages=iter([AIMessage(content=text)]))


async def test_falls_back_when_primary_fails(monkeypatch):
    logged = []

    async def fake_log(*args):
        logged.append(args)

    monkeypatch.setattr(llm, "_log", fake_log)
    monkeypatch.setitem(llm.ROUTES, "t", [Route("groq", "a"), Route("gemini", "b")])

    def build(route):
        return Boom(messages=iter([])) if route.provider == "groq" else fake_ok("hello world")

    result = StreamResult()
    chunks = [c async for c in stream_chat("t", [HumanMessage("hi")], result, build=build)]
    assert "".join(chunks) == "hello world"
    assert result.route == Route("gemini", "b")
    assert result.fallback_used is True
    assert len(logged) == 2  # the failed attempt and the successful one are both logged


async def test_all_routes_failing_raises(monkeypatch):
    async def fake_log(*args):
        pass

    monkeypatch.setattr(llm, "_log", fake_log)
    monkeypatch.setitem(llm.ROUTES, "t", [Route("groq", "a")])
    result = StreamResult()
    try:
        _ = [
            c
            async for c in stream_chat(
                "t", [HumanMessage("hi")], result, build=lambda r: Boom(messages=iter([]))
            )
        ]
    except RuntimeError as e:
        assert "all models failed" in str(e)
    else:
        raise AssertionError("expected RuntimeError")


def test_scene_and_helper_routes_ask_for_low_reasoning_but_chat_does_not():
    from app.llm import ROUTES

    assert ROUTES["lesson_scene"][0].reasoning == "low"
    assert (
        ROUTES["lesson_plan"][0].reasoning == "low"
        and ROUTES["lesson_critic"][0].reasoning == "low"
    )
    assert ROUTES["tutor_agent"][0].reasoning is None  # the Tutor keeps its default depth
    assert ROUTES["tutor_agent"][0] != ROUTES["lesson_scene"][0]  # and routes stay distinct values


def test_short_per_minute_limits_are_waited_for_and_daily_ones_are_not():
    from app.llm import short_wait

    tpm = "RateLimitError: Error code: 429 - tokens per minute (TPM): Limit 8000. Please try again in 12.6s."  # noqa: E501
    assert short_wait(tpm) == 13.1
    assert short_wait("429 tokens per day (TPD). Please try again in 3m12.5s.") is None
    assert short_wait("429 per minute. Please try again in 20.3s.") == 20.8  # seen live
    assert short_wait("429 per minute. Please try again in 1m5s.") is None  # too long to wait
    assert short_wait("TimeoutError: ") is None and short_wait(None) is None


async def test_a_minute_budget_makes_the_second_big_request_wait_instead_of_hitting_a_429():
    import app.llm as llm

    model = f"zz-{uuid.uuid4().hex[:8]}"
    # two server processes: each has its own object, the count is shared; the "minute" is 2 s here
    one, two = (llm.MinuteBudget(model, 8000, window=2) for _ in range(2))
    start = time.monotonic()
    first = await one.reserve(7000)  # a scene request
    await two.reserve(500)  # a small one fits beside it
    assert time.monotonic() - start < 1
    await llm.settle(first, type("M", (), {"usage_metadata": {"total_tokens": 6000}})())
    assert (await two._try(1500))[0]  # the real cost was lower, so this fits now: 8000 in all
    assert (await two._try(1))[0] is None
    await two.reserve(7000)  # its repair: must wait until the scene has left the window
    assert time.monotonic() - start >= 1.9
    await one.reserve(9000)  # bigger than a whole minute: waits for an empty window, then goes
    assert time.monotonic() - start >= 3.9
    async with llm.engine.begin() as db:
        await db.execute(llm.delete(llm.TokenSpend).where(llm.TokenSpend.model == model))


async def test_a_provider_that_is_down_is_skipped_for_a_while_then_tried_again(monkeypatch):
    async def fake_log(*args):
        pass

    down, up = Route("groq", "a"), Route("gemini", "b")
    monkeypatch.setattr(llm, "_log", fake_log)
    monkeypatch.setitem(llm.ROUTES, "t", [down, up])
    tried = []

    class Quota(GenericFakeChatModel):
        def _stream(self, *a, **k):
            raise RuntimeError("Error code: 429 - tokens per day (TPD): try again in 7m12s")

    def build(route):
        tried.append(route)
        return Quota(messages=iter([])) if route == down else fake_ok("hi")

    async def ask() -> StreamResult:
        result = StreamResult()
        assert [c async for c in stream_chat("t", [HumanMessage("q")], result, build=build)]
        return result

    await ask()
    second = await ask()
    assert tried == [down, up, up]  # the second question did not ask Groq first
    assert second.fallback_used  # and still says it is not the first choice
    llm._resting[down] -= llm.DAILY_REST
    await ask()
    assert tried[3:] == [down, up]


def test_only_a_provider_that_is_down_rests_and_never_all_of_them(monkeypatch):
    a, b = Route("groq", "a"), Route("gemini", "b")
    monkeypatch.setitem(llm.ROUTES, "t", [a, b])
    llm.rest_if_down(a, "ValueError: unparseable output: it said 503 things")
    llm.rest_if_down(a, "BadRequestError: Error code: 400 - tool call failed")
    llm.rest_if_down(a, "RateLimitError: Error code: 429 - try again in 20.3s")
    assert llm.awake_routes("t") == [(0, a), (1, b)]
    llm.rest_if_down(a, "TimeoutError: ")
    assert llm.awake_routes("t") == [(1, b)]
    llm.rest_if_down(b, "ServerError: 503 UNAVAILABLE. The model is overloaded.")
    assert llm.awake_routes("t") == [(0, a), (1, b)]  # better to try than to give up
