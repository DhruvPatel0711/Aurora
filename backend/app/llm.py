"""Model routing: each task has an ordered list of models; fall back on failure; log every call."""

import asyncio
import json
import logging
import re
import time
import uuid
from collections.abc import AsyncIterator, Callable
from dataclasses import dataclass, field
from typing import cast

from langchain_core.language_models import BaseChatModel
from langchain_core.messages import AIMessage, AIMessageChunk, BaseMessage
from pydantic import BaseModel
from sqlalchemy import delete, func, insert, select, text, update

from app import own_keys, own_net
from app.config import settings
from app.db import Session, engine
from app.models import LlmCall, TokenSpend

log = logging.getLogger(__name__)

FIRST_TOKEN_TIMEOUT = 45  # seconds a streaming model may stay silent before the next is tried
CALL_TIMEOUT = (
    90  # seconds; a provider that hangs (seen: Gemini under load, 300 s) must not stall a turn
)


@dataclass(frozen=True)
class Route:
    provider: str  # groq | gemini | ollama
    model: str
    reasoning: str | None = (
        None  # gpt-oss only: "low" | "medium" | "high"; fewer hidden tokens when low
    )
    key_id: uuid.UUID | None = None  # a person's own key (own_keys.py); None: the one in .env


# Per-task routing table: the first route is tried first, the rest are fallbacks.
_BIG = [
    Route("groq", "openai/gpt-oss-120b"),
    Route("gemini", "gemini-3.5-flash"),
    Route("ollama", "qwen3:4b"),
]
# A smaller Groq model for helper calls: rate limits are counted per model, so this keeps
# query rewriting and grading from eating the chat model's token budget. Measured on Groq
# (6 structured-output calls each): gpt-oss-20b 6/6, qwen3.8-27b 5/6 with function calling
# and 0/6 with json_schema, so qwen is not used for structured output.
_HELPER = [
    Route("groq", "openai/gpt-oss-20b", reasoning="low"),
    Route("gemini", "gemini-3.5-flash"),
    Route("ollama", "qwen3:4b"),
]
# Writing a scene from rules and an example needs little hidden reasoning; the checker catches
# mistakes. Measured: scene calls spent about 1,400 output tokens each, mostly reasoning.
_SCENE = [
    Route("groq", "openai/gpt-oss-120b", reasoning="low"),
    Route("gemini", "gemini-3.5-flash"),
    Route("ollama", "qwen3:4b"),
]
# A message with a picture needs a model that can see. Gemini first; the Groq model is a last
# resort and may not accept images (not verified live).
_VISION = [
    Route("gemini", "gemini-3.5-flash"),
    Route("gemini", "gemini-3.1-flash-lite"),
    Route("groq", "qwen/qwen3.8-27b"),
]
ROUTES: dict[str, list[Route]] = {
    "tutor_vision": _VISION,
    "tutor_chat": _BIG,
    "tutor_agent": _BIG,
    "assess": _HELPER,  # own rate-limit bucket: the Tutor already uses the big model
    "rag_rewrite": _HELPER,
    "rag_grade": _HELPER,
    "citation_check": _HELPER,
    "lesson_scene": _SCENE,
    "lesson_critic": _HELPER,
    "lesson_plan": _HELPER,
    # measured: qwen3:4b on this PC needed over 90 s for one reflection, the helper models 3 s
    "memory": _HELPER,
}


def own_route(choice: own_keys.Chosen, task: str) -> Route:
    """The route of a person's own key. The provider decides which form a scene is asked in."""
    company = own_keys.BY_ADDRESS.get(choice.address)
    provider = {"Groq": "groq", "Google Gemini": "gemini"}.get(company.name if company else "")
    shared = next(
        (r for r in ROUTES[task] if (r.provider, r.model) == (provider, choice.model)), None
    )
    reasoning = shared.reasoning if shared else None
    return Route(provider or "other", choice.model, reasoning, choice.key_id)


async def own_model(route: Route) -> BaseChatModel:
    """The model for one call with a person's own key, which is counted here."""
    assert route.key_id is not None
    key = await own_keys.take(route.key_id)
    if route.provider == "gemini":  # its own library, as with the shared key; its address is fixed
        return _gemini(route.model, key.secret)
    return own_net.chat_model(key.address, key.secret, route.model, route.reasoning)


async def model_for(route: Route, build: Callable[[Route], BaseChatModel] | None):
    return await own_model(route) if route.key_id else (build or build_model)(route)


async def routes_for(task: str) -> list[tuple[int, Route]]:
    """The person's own choice first, then the shared routes, as for everyone."""
    need = own_keys.NEED_OF.get(task)
    choice = await own_keys.chosen(need) if need else None
    return awake_routes(task, own_route(choice, task) if choice else None)


def failure(route: Route, e: Exception) -> tuple[str, str]:
    """(what to route by, what to keep and show). They differ for an own key: a company's message
    can repeat part of the key, and it would go into the log, the export and the page."""
    raw = f"{type(e).__name__}: {e}"[:2000]
    if route.key_id is None:
        return raw, raw
    return raw, f"KeyStop: {own_net.what_went_wrong(e, 'Your own key', route.model)}"


def _gemini(model: str, key: str) -> BaseChatModel:
    from langchain_google_genai import ChatGoogleGenerativeAI

    # thinking_budget=0: Gemini 3.5 otherwise spends hundreds of hidden tokens (6-80 s)
    # even on trivial chat. Lesson planning in M4 can raise it per task.
    return ChatGoogleGenerativeAI(model=model, google_api_key=key, max_retries=0, thinking_budget=0)


def build_model(route: Route) -> BaseChatModel:
    """Create the chat model; raises if the provider is not configured."""
    if route.provider == "groq":
        if not settings.groq_api_key:
            raise RuntimeError("GROQ_API_KEY is not set")
        from langchain_groq import ChatGroq

        effort = {"reasoning_effort": route.reasoning} if route.reasoning else {}
        return ChatGroq(model=route.model, api_key=settings.groq_api_key, max_retries=0, **effort)
    if route.provider == "gemini":
        if not settings.gemini_api_key:
            raise RuntimeError("GEMINI_API_KEY is not set")
        return _gemini(route.model, settings.gemini_api_key)
    if route.provider == "ollama":
        from langchain_ollama import ChatOllama

        return ChatOllama(model=route.model, base_url=settings.ollama_base_url)
    raise ValueError(f"unknown provider {route.provider}")


# a scene request is ~7,000 of Groq's 8,000 tokens a minute, so one wait is not always enough
MAX_WAITS = 2
MAX_RETRY_WAIT = (
    60.0  # a per-minute window always resets within a minute; seen: "try again in 20.3s"
)


GROQ_TOKENS_PER_MINUTE = 8000  # free tier, per model; Groq counts the prompt and the reply
# what a reply may cost, reserved before the call (measured: a scene reply is 650 to 2,400 tokens)
REPLY_RESERVE = {"lesson_scene": 2500, "tutor_agent": 1500, "tutor_chat": 1500}


class MinuteBudget:
    """Our own count of one model's tokens over the last minute. A call waits here until its
    estimate fits, instead of being sent, refused with a 429 and retried: two big requests in
    one minute (a scene and its repair) are more than Groq's free tier allows. The count is in
    the database, because every server process spends from the same quota."""

    def __init__(self, model: str, limit: int, window: float = 60) -> None:
        self.model, self.limit, self.window = model, limit, window
        self.lock = asyncio.Lock()

    async def _try(self, tokens: float) -> tuple[int | None, float]:
        """(the booked entry, 0), or (None, seconds until the oldest entry leaves the window)."""
        mine = TokenSpend.model == self.model
        async with engine.begin() as db:  # the lock is held for a moment, never while waiting
            await db.execute(text("SELECT pg_advisory_xact_lock(hashtext(:m))"), {"m": self.model})
            age = func.extract("epoch", func.clock_timestamp() - TokenSpend.at)
            await db.execute(delete(TokenSpend).where(mine, age >= self.window))
            used, oldest = (
                await db.execute(select(func.sum(TokenSpend.tokens), func.max(age)).where(mine))
            ).one()
            if oldest is not None and used + tokens > self.limit:
                return None, self.window - float(oldest)
            # a request bigger than the whole minute still goes, alone
            new = insert(TokenSpend).values(model=self.model, tokens=tokens)
            return await db.scalar(new.returning(TokenSpend.id)), 0

    async def reserve(self, tokens: float) -> int:
        async with self.lock:  # callers in this process queue in order
            while True:
                entry, wait = await self._try(tokens)
                if entry is not None:
                    return entry
                await asyncio.sleep(max(wait, 0.05))


_budgets: dict[str, MinuteBudget] = {}


def budget_for(route: Route) -> MinuteBudget | None:
    if route.provider != "groq" or route.key_id:  # an own key has its own quota, unknown to us
        return None
    return _budgets.setdefault(route.model, MinuteBudget(route.model, GROQ_TOKENS_PER_MINUTE))


def estimate_tokens(task: str, messages: list[BaseMessage], extra: object = None) -> float:
    """Prompt tokens at about 3.5 characters each (schemas and tool lists count), plus the reply."""
    chars = sum(len(str(m.content)) for m in messages) + (
        len(json.dumps(extra, default=str)) if extra else 0
    )
    return chars / 3.5 + REPLY_RESERVE.get(task, 1000)


async def settle(entry: int | None, message) -> None:
    """Replace the estimate with what the provider reports it used, when it reports it."""
    usage = getattr(message, "usage_metadata", None) or {}
    if entry is not None and usage.get("total_tokens"):
        async with engine.begin() as db:
            await db.execute(
                update(TokenSpend)
                .where(TokenSpend.id == entry)
                .values(tokens=usage["total_tokens"])
            )


def short_wait(error: str | None) -> float | None:
    """Seconds to wait when a provider says a per-minute limit resets soon; None otherwise
    (a daily limit, or any other error, goes straight to the next route)."""
    if not error or "429" not in error or "per day" in error:
        return None
    m = re.search(r"try again in (?:(\d+)m)?([\d.]+)s", error)
    if not m:
        return None
    seconds = int(m.group(1) or 0) * 60 + float(m.group(2))
    return seconds + 0.5 if seconds <= MAX_RETRY_WAIT else None


DAILY_REST = 300.0  # seconds a model is left alone after its daily limit
DOWN_REST = 60.0  # and after a timeout or a server error, which often pass quickly
# shortcut: each server process learns this by itself, move it to the database with many processes
_resting: dict[Route, float] = {}


def awake_routes(task: str, own: Route | None = None) -> list[tuple[int, Route]]:
    """The routes to try, without those that just failed: a silent provider costs 45 to 90 seconds
    on every call. When all of them are resting, all are tried."""
    routes = list(enumerate([*([own] if own else []), *ROUTES[task]]))
    now = time.monotonic()
    return [(i, r) for i, r in routes if _resting.get(r, 0) <= now] or routes


def rest_if_down(route: Route, error: str) -> None:
    """Leave a provider alone for a while when it is down or out of quota. A bad answer or a
    refused request says nothing about the next call, so those do not count."""
    if short_wait(error) is not None or error.startswith("ValueError"):  # ours: a bad answer
        return
    # an own key that is wrong, used up or gone stays so until its owner changes it: see wake
    if route.key_id and re.search(r"KeyStop|\b40[134]\b|API key", error):
        _resting[route] = time.monotonic() + DAILY_REST
    elif "429" in error:
        _resting[route] = time.monotonic() + DAILY_REST
    elif re.search(r"Timeout|Connect|InternalServerError|ServiceUnavailable|\b50[234]\b", error):
        _resting[route] = time.monotonic() + DOWN_REST


def wake(key_id: uuid.UUID) -> None:
    """Its owner changed something about this key: try it again at once."""
    for route in [r for r in _resting if r.key_id == key_id]:
        del _resting[route]


@dataclass
class StreamResult:
    """Filled in while streaming; read after the stream ends."""

    route: Route | None = None
    fallback_used: bool = False
    text: str = ""
    message: AIMessageChunk | None = None  # the complete reply, including any tool calls
    errors: list[str] = field(default_factory=list)


def _describe(messages: list[BaseMessage]) -> list[dict]:
    """JSON-safe copy of the prompt for the call log, including tool calls."""
    out = []
    for m in messages:
        item: dict = {"role": m.type, "content": m.content}
        if isinstance(m, AIMessage) and m.tool_calls:
            item["tool_calls"] = [{"name": t["name"], "args": t["args"]} for t in m.tool_calls]
        out.append(item)
    return out


def _output_log(text: str, message: AIMessageChunk | None) -> str | None:
    calls = [f"{t['name']}({t['args']})" for t in (message.tool_calls if message else [])]
    if calls:
        suffix = "[tool calls] " + "; ".join(calls)
        text = f"{text}\n{suffix}" if text else suffix
    return text or None


async def stream_chat(
    task: str,
    messages: list[BaseMessage],
    result: StreamResult,
    *,
    prompt_name: str | None = None,
    prompt_hash: str | None = None,
    agent: str | None = None,
    tools: list | None = None,
    build: Callable[[Route], BaseChatModel] | None = None,
) -> AsyncIterator[str]:
    """Yield text chunks from the first route that works; with `tools`, the model may call them.

    A route is abandoned only if it fails before its first token or tool call; once output
    has been sent, switching models would garble the reply, so errors then propagate.
    The complete reply (including tool calls) ends up in `result.message`.
    """
    log_input = _describe(messages)
    attempts = await routes_for(task)
    retried: list[int] = []  # routes waited for; each may wait MAX_WAITS times
    while attempts:
        i, route = attempts.pop(0)
        start = time.perf_counter()
        full: AIMessageChunk | None = None
        cause: str | None = None
        error: str | None = None
        entry: int | None = None
        try:
            budget = budget_for(route)
            if budget:
                entry = await budget.reserve(estimate_tokens(task, messages, tools))
            model = await model_for(route, build)
            if tools:
                model = model.bind_tools(tools)
            stream = model.astream(messages).__aiter__()
            while True:
                try:  # a provider that is silent for too long is abandoned before any output
                    chunk = await asyncio.wait_for(
                        anext(stream), None if result.route else FIRST_TOKEN_TIMEOUT
                    )
                except StopAsyncIteration:
                    break
                if not isinstance(chunk, AIMessageChunk):
                    continue
                full = chunk if full is None else full + chunk
                text = chunk.text if isinstance(chunk.text, str) else chunk.text()
                if (text or chunk.tool_call_chunks) and result.route is None:
                    result.route, result.fallback_used = route, i > 0
                if text:
                    result.text += text
                    yield text
            await settle(entry, full)
        except Exception as e:  # noqa: BLE001 - any provider failure triggers fallback
            cause, error = failure(route, e)
            result.errors.append(f"{route.provider}/{route.model}: {error}")
            rest_if_down(route, cause)
            if result.route is not None:  # failed mid-stream: cannot switch silently
                await _log(
                    task,
                    agent,
                    route,
                    prompt_name,
                    prompt_hash,
                    log_input,
                    _output_log(result.text, full),
                    full,
                    start,
                    i > 0,
                    error,
                )
                if route.key_id:
                    raise RuntimeError(error) from None
                raise
        await _log(
            task,
            agent,
            route,
            prompt_name,
            prompt_hash,
            log_input,
            _output_log(result.text, full) if result.route == route else None,
            full,
            start,
            i > 0,
            error,
        )
        if result.route is not None:
            result.message = full
            return
        wait = short_wait(cause)
        if wait is not None and retried.count(i) < MAX_WAITS:
            # a per-minute limit that frees up within seconds: waiting beats a slower, weaker model
            retried.append(i)
            await asyncio.sleep(wait)
            attempts.insert(0, (i, route))
    raise RuntimeError("all models failed: " + " | ".join(result.errors))


async def complete_structured[T: BaseModel](
    task: str,
    messages: list[BaseMessage],
    schema: type[T]
    | dict
    | Callable[[Route], dict],  # or a JSON Schema (per route); result is then a dict
    *,
    prompt_name: str | None = None,
    prompt_hash: str | None = None,
    agent: str | None = None,
    build: Callable[[Route], BaseChatModel] | None = None,
) -> tuple[T, Route, bool]:
    """Call the first route that returns output matching `schema`.

    Returns (parsed result, route used, whether a fallback route was used).
    """
    log_input = [{"role": m.type, "content": m.content} for m in messages]
    errors: list[str] = []
    attempts = await routes_for(task)
    retried: list[int] = []  # routes waited for; each may wait MAX_WAITS times
    while attempts:
        i, route = attempts.pop(0)
        start = time.perf_counter()
        raw = None
        parsed: T | None = None
        cause: str | None = None
        error: str | None = None
        entry: int | None = None
        try:
            wanted = schema(route) if callable(schema) and not isinstance(schema, type) else schema
            budget = budget_for(route)
            if budget:
                shape = wanted.model_json_schema() if isinstance(wanted, type) else wanted
                entry = await budget.reserve(estimate_tokens(task, messages, shape))
            model = (await model_for(route, build)).with_structured_output(
                wanted,  # ty: ignore[invalid-argument-type]
                method="json_schema",
                include_raw=True,
            )
            out = cast(
                dict, await asyncio.wait_for(model.ainvoke(messages), CALL_TIMEOUT)
            )  # include_raw=True -> dict
            raw = out.get("raw")
            await settle(entry, raw)
            if out.get("parsing_error") or out.get("parsed") is None:
                raise ValueError(f"unparseable output: {out.get('parsing_error')}")
            parsed = out["parsed"]
        except Exception as e:  # noqa: BLE001 - any provider failure triggers fallback
            cause, error = failure(route, e)
            errors.append(f"{route.provider}/{route.model}: {error}")
            rest_if_down(route, cause)
        await _log(
            task, agent, route, prompt_name, prompt_hash, log_input,
            _dump(parsed),
            raw, start, i > 0, error,
        )  # fmt: skip
        if parsed is not None:
            return parsed, route, i > 0
        wait = short_wait(cause)
        if wait is not None and retried.count(i) < MAX_WAITS:
            retried.append(i)
            await asyncio.sleep(wait)
            attempts.insert(0, (i, route))
    raise RuntimeError("all models failed: " + " | ".join(errors))


def _dump(parsed) -> str | None:
    if parsed is None:
        return None
    return json.dumps(parsed) if isinstance(parsed, dict) else parsed.model_dump_json()


async def _log(
    task,
    agent,
    route,
    prompt_name,
    prompt_hash,
    log_input,
    output,
    full,
    start,
    fallback_used,
    error,
) -> None:
    usage = getattr(full, "usage_metadata", None) or {}
    if error:  # also in llm_calls; the log line makes failures visible while the server runs
        log.warning(
            "model call failed",
            extra={
                "task": task,
                "provider": route.provider,
                "model": route.model,
                "error": error[:300],
            },
        )
    async with Session() as db:
        db.add(
            LlmCall(
                task=task,
                agent=agent,
                provider=route.provider,
                model=route.model,
                prompt_name=prompt_name,
                prompt_hash=prompt_hash,
                input=log_input,
                output=output,
                tokens_in=usage.get("input_tokens"),
                tokens_out=usage.get("output_tokens"),
                latency_ms=int((time.perf_counter() - start) * 1000),
                own_key=route.key_id is not None,
                fallback_used=fallback_used,
                error=error,
            )
        )
        await db.commit()
