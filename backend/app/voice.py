"""Speech to text: the browser records, Groq's Whisper turns it into words."""

import logging

import httpx
from fastapi import APIRouter, File, HTTPException, UploadFile

from app.config import settings
from app.limits import count_request
from app.own_keys import KeyStop, chosen, hear

log = logging.getLogger(__name__)
router = APIRouter()

MODEL = "whisper-large-v3-turbo"
URL = "https://api.groq.com/openai/v1/audio/transcriptions"
MAX_BYTES = 8 * 1024 * 1024  # about 10 minutes of speech; the free tier allows 25 MB
ALLOWED = (
    "audio/webm",
    "audio/ogg",
    "audio/mp4",
    "audio/mpeg",
    "audio/wav",
    "audio/x-wav",
    "video/webm",
)


async def transcribe(audio: bytes, filename: str, content_type: str) -> str:
    async with httpx.AsyncClient(timeout=60) as client:
        r = await client.post(
            URL,
            headers={"Authorization": f"Bearer {settings.groq_api_key}"},
            data={"model": MODEL, "response_format": "json", "temperature": "0"},
            files={"file": (filename, audio, content_type)},
        )
    if r.status_code == 429:
        raise HTTPException(429, "Speech recognition is busy. Try again in a minute.")
    if r.status_code >= 400:
        raise HTTPException(502, "Speech recognition failed. You can type instead.")
    return str(r.json().get("text", "")).strip()


@router.post("/api/transcribe")
async def transcribe_audio(file: UploadFile = File(...)) -> dict:
    own = await chosen("speech")
    if not own and not settings.groq_api_key:
        raise HTTPException(503, "Speech recognition needs a Groq key in .env.")
    kind = (file.content_type or "").split(";")[0].strip().lower()
    if kind not in ALLOWED:
        raise HTTPException(415, "Unsupported audio type.")
    audio = await file.read(MAX_BYTES + 1)
    if len(audio) > MAX_BYTES:
        raise HTTPException(413, "That recording is too long.")
    if not audio:
        raise HTTPException(400, "The recording is empty.")
    await count_request()
    name = file.filename or "speech.webm"
    if own:
        try:
            return {"text": await hear(own, audio, name, kind)}
        except KeyStop as e:  # then the shared key, as for everyone
            log.warning("own key failed", extra={"task": "speech", "error": str(e)})
            if not settings.groq_api_key:
                raise HTTPException(502, f"{e} You can type instead.") from None
    return {"text": await transcribe(audio, name, kind)}
