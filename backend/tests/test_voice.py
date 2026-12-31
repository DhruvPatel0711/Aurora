import httpx
import pytest

from app import voice
from app.main import app


def _browser() -> httpx.AsyncClient:
    return httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://t")


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setattr(voice.settings, "groq_api_key", "test-key")
    return _browser()


async def _post(client, data=b"abc", kind="audio/webm"):
    return await client.post("/api/transcribe", files={"file": ("speech.webm", data, kind)})


async def test_returns_the_transcript(client, monkeypatch):
    async def fake(audio, filename, content_type):
        assert audio == b"abc" and content_type == "audio/webm"
        return "hello tutor"

    monkeypatch.setattr(voice, "transcribe", fake)
    assert (await _post(client)).json() == {"text": "hello tutor"}


async def test_codec_suffix_is_accepted(client, monkeypatch):
    async def fake(*_):
        return "ok"

    monkeypatch.setattr(voice, "transcribe", fake)
    assert (await _post(client, kind="audio/webm;codecs=opus")).status_code == 200


async def test_rejects_wrong_type_empty_and_huge(client, monkeypatch):
    assert (await _post(client, kind="text/plain")).status_code == 415
    assert (await _post(client, data=b"")).status_code == 400
    monkeypatch.setattr(voice, "MAX_BYTES", 2)
    assert (await _post(client, data=b"abc")).status_code == 413


async def test_needs_a_key(monkeypatch):
    monkeypatch.setattr(voice.settings, "groq_api_key", "")
    assert (await _post(_browser())).status_code == 503
