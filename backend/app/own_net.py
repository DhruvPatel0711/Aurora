"""The only way out for a person's own API key: to its own address, and never into this network.

The address was typed by a user and is called by this server, so it could be aimed at this computer
or the router. Every request resolves the name here, refuses it unless all its addresses are public,
and connects to the address that was checked: a name that changes its answer in between (DNS
rebinding) gains nothing. Redirects are not followed and no proxy is used.
"""

import asyncio
import ipaddress
import re
import socket
from collections.abc import AsyncIterator
from typing import Any
from urllib.parse import urlsplit

import httpx
from langchain_groq import ChatGroq

from app.guard import _ip

MOST = 30_000_000  # bytes of one answer; more is no answer a model gives
HOST = "own-key.invalid"  # callers never name the real one: Guarded puts it in
V6 = ipaddress.ip_network("2000::/3")  # the public part; the rest can hold a private IPv4,
TO_V4 = ipaddress.ip_network("2002::/16")  # as this can, and Python calls both public


class KeyStop(Exception):
    """An own key was not used, or the company refused. The text is safe to show and to log."""


def tidy(address: str) -> str:
    """An address a key may be sent to, or KeyStop. Whether it is public is asked at each call."""
    # visible ASCII without the backslash, which programs read in different ways
    if not re.fullmatch(r"[!-\[\]-~]{1,500}", address := address.strip()):
        raise KeyStop("This address cannot be used. It should look like https://api.example.com/v1")
    try:
        parts = urlsplit(address)
        _ = parts.port  # raises if it is no number up to 65535
    except ValueError:
        raise KeyStop("This address cannot be read.") from None
    if not parts.hostname or "@" in parts.netloc or "?" in address or "#" in address:
        raise KeyStop("Leave out names, keys and everything after ? or # in the address.")
    if parts.scheme != "https":
        raise KeyStop("The address must start with https://, or the key could be read on the way.")
    return address.rstrip("/")


async def lookup(host: str, port: int) -> list[str]:
    found = await asyncio.get_running_loop().getaddrinfo(host, port, type=socket.SOCK_STREAM)
    return [str(entry[4][0]) for entry in found]


async def public_address(host: str, port: int) -> str:
    """The IP to connect to. One private address among several is enough to refuse."""
    try:
        ips = [_ip(a.split("%")[0]) for a in await lookup(host, port)]
    except (OSError, UnicodeError):
        ips = []
    if not ips or any(
        ip is None
        or not ip.is_global
        or ip.is_multicast
        or (ip.version == 6 and (ip not in V6 or ip in TO_V4))
        for ip in ips
    ):
        # one sentence for both, so nobody learns which names exist in this network
        raise KeyStop("This address was not found on the public internet.")
    return str(min(ips, key=lambda ip: ip.version))  # IPv4 first: it works everywhere


class _Body(httpx.AsyncByteStream):
    """An answer as it comes in, cut off when absurdly long. Closing it ends the connection."""

    def __init__(self, response: httpx.Response, line: httpx.AsyncBaseTransport) -> None:
        self.response, self.line = response, line

    async def __aiter__(self) -> AsyncIterator[bytes]:
        size = 0
        async for part in self.response.stream:  # ty: ignore[not-iterable]
            size += len(part)
            if size > MOST:
                raise httpx.ReadError("the answer is too long")
            yield part

    async def aclose(self) -> None:
        await self.response.aclose()
        await self.line.aclose()


def connection() -> httpx.AsyncBaseTransport:
    return httpx.AsyncHTTPTransport()


class Guarded(httpx.AsyncBaseTransport):
    def __init__(self, address: str, secret: str) -> None:
        self.address, self.secret = address, secret

    async def handle_async_request(self, request: httpx.Request) -> httpx.Response:
        # langchain-groq always asks for /openai/v1/...; the company has its own path
        path = request.url.path.removeprefix("/openai/v1")
        url = httpx.URL(self.address + path)
        ip = await public_address(url.host, url.port or 443)
        headers = httpx.Headers(request.headers)
        headers["Host"] = url.netloc.decode()
        headers["Authorization"] = f"Bearer {self.secret}"
        headers["Accept-Encoding"] = "identity"  # so that MOST counts what is really kept
        line = connection()
        try:
            response = await line.handle_async_request(
                httpx.Request(
                    request.method,
                    url.copy_with(host=ip),
                    headers=headers,
                    stream=request.stream,
                    # the certificate must still be for the name
                    extensions={**request.extensions, "sni_hostname": url.host},
                )
            )
            body = _Body(response, line)
            if response.status_code == 200:
                return httpx.Response(200, headers=response.headers, stream=body)
            try:
                text = (await httpx.Response(200, stream=body).aread()).decode("utf-8", "replace")
            finally:
                await body.aclose()
        except BaseException:
            await line.aclose()
            raise
        # A company may repeat part of the key in its answer, so only what the router needs is kept
        wait = re.search(r"try again in (?:\d+m)?[\d.]+s", text)
        said = " ".join([*(["per day"] if "per day" in text else []), *([wait[0]] if wait else [])])
        status = response.status_code if response.status_code >= 400 else 502  # a redirect
        return httpx.Response(status, json={"error": {"message": said or "refused"}})


def client(address: str, secret: str, timeout: float) -> httpx.AsyncClient:
    return httpx.AsyncClient(
        transport=Guarded(address, secret),
        base_url=f"https://{HOST}",
        follow_redirects=False,
        trust_env=False,
        timeout=timeout,
    )


class OtherCompany(ChatGroq):
    """Any company that speaks the OpenAI format. Groq's class writes that format; what only Groq
    takes is left out here, because others refuse a field they do not know."""

    forced: bool = True  # some of Claude's models refuse a function that must be called

    @property
    def _default_params(self) -> dict[str, Any]:
        return {"model": self.model_name, "stream": self.streaming}

    def bind_tools(self, tools, *, tool_choice=None, **kwargs):  # ty: ignore[invalid-method-override]
        if tool_choice and not self.forced:
            tool_choice = "auto"
        return super().bind_tools(tools, tool_choice=tool_choice, **kwargs)

    def with_structured_output(self, schema=None, *, include_raw=False, **kwargs):  # ty: ignore[invalid-method-override]
        """As a function to call: more companies take a free form there than as a JSON schema."""
        if isinstance(schema, dict):
            schema = {**schema, "title": "answer"}
        return super().with_structured_output(
            schema, method="function_calling", include_raw=include_raw
        )


def chat_model(address: str, secret: str, model: str, reasoning: str | None):
    """A chat model behind Guarded. It is not told the key, so no trace or error can hold it."""
    common = {
        "model": model,
        "api_key": "kept-in-guarded",
        "base_url": f"https://{HOST}",
        "max_retries": 0,
        "http_async_client": client(address, secret, 90),
    }
    if urlsplit(address).hostname == "api.groq.com":
        effort = {"reasoning_effort": reasoning} if reasoning else {}
        return ChatGroq(**common, **effort)
    return OtherCompany(**common, forced=urlsplit(address).hostname != "api.anthropic.com")


def spoken_status(e: BaseException) -> int | None:
    """The HTTP status in an error of any of the libraries."""
    for name in ("status_code", "code"):
        if isinstance(status := getattr(e, name, None), int):
            return status
    found = re.search(r"\b([45]\d\d)\b", str(e))
    return int(found[1]) if found else None


def what_went_wrong(e: BaseException, name: str, model: str) -> str:
    """An error of an own key in our own words: the company's could hold part of the key."""
    cause: BaseException | None = e
    while cause:  # the libraries wrap it
        if isinstance(cause, KeyStop):
            return str(cause)
        cause = cause.__cause__ or cause.__context__
    if isinstance(e, ValueError):  # before the status: the answer itself may hold such a number
        return f"{name} gave an answer Aurora cannot use."
    status = spoken_status(e)
    if status in (401, 403) or "API key" in str(e):
        return f"{name} did not accept the key ({status or 401})."
    if status == 404:
        return f"{name} does not know the model {model} (404)."
    if status == 429:
        return f"{name} said: too many requests (429)."
    if status and status >= 500:
        return f"{name} has a problem right now ({status})."
    if status:
        return f"{name} refused the request ({status})."
    return f"{name} did not answer ({type(e).__name__})."


def read_json(answer: httpx.Response) -> dict:
    try:
        data = answer.json()
    except ValueError:
        data = None
    if not isinstance(data, dict):
        raise ValueError("no JSON object")
    return data
