import asyncio
import gc
from contextlib import asynccontextmanager

from fastapi import FastAPI
from langgraph.checkpoint.postgres.aio import AsyncPostgresSaver
from psycopg.rows import dict_row
from psycopg_pool import AsyncConnectionPool

from app import logs
from app.account_export import router as account_export_router
from app.agent.graph import build_graph
from app.auth import router as auth_router
from app.auth import signed_in_only
from app.backup import daily_backups
from app.boards import router as boards_router
from app.cards import router as cards_router
from app.chat import router as chat_router
from app.config import settings
from app.devices import router as devices_router
from app.documents import router as documents_router
from app.guard import same_machine_only
from app.own_keys import router as own_keys_router
from app.profile import router as profile_router
from app.rag import jobs
from app.review import router as review_router
from app.scene_library import router as scene_library_router
from app.share import router as share_router
from app.tts import router as tts_router
from app.tts import warm as warm_voice
from app.voice import router as voice_router

RUN_HINT = (
    "psycopg cannot use the default Windows event loop. Start the server with "
    "`uv run uvicorn app.main:app --loop asyncio:SelectorEventLoop` (see README)."
)


@asynccontextmanager
async def lifespan(app: FastAPI):
    if type(asyncio.get_running_loop()).__name__ == "ProactorEventLoop":
        raise RuntimeError(RUN_HINT)
    # The LangGraph checkpointer keeps each conversation's agent state in Postgres.
    dsn = settings.database_url.replace("postgresql+asyncpg://", "postgresql://")
    async with AsyncConnectionPool(
        dsn,
        kwargs={"autocommit": True, "prepare_threshold": 0, "row_factory": dict_row},
        open=False,
    ) as pool:
        await pool.open()
        # its tables are made by `alembic upgrade head` (migrations/env.py): the app may not
        saver = AsyncPostgresSaver(pool)  # ty: ignore[invalid-argument-type]
        app.state.graph = build_graph(saver)
        backups = asyncio.create_task(daily_backups())
        voice = asyncio.create_task(warm_voice())
        readers = [asyncio.create_task(jobs.worker()) for _ in range(jobs.WORKERS)]
        # The loaded modules (about 238,000 objects) stay for good. Without this, each full garbage
        # collection looks through them all, and every request waits about 0.1 s for it.
        gc.collect()
        gc.freeze()
        yield
        backups.cancel()
        voice.cancel()
        for reader in readers:
            reader.cancel()
        await asyncio.gather(*readers, return_exceptions=True)  # they hand their files back


logs.setup()
app = FastAPI(title="Aurora", lifespan=lifespan)
app.middleware("http")(signed_in_only)
app.middleware("http")(same_machine_only)  # added last, so it runs first
app.include_router(auth_router)
app.include_router(account_export_router)
app.include_router(chat_router)
app.include_router(cards_router)
app.include_router(boards_router)
app.include_router(share_router)
app.include_router(scene_library_router)
app.include_router(review_router)
app.include_router(documents_router)
app.include_router(voice_router)
app.include_router(tts_router)
app.include_router(profile_router)
app.include_router(own_keys_router)
app.include_router(devices_router)


@app.get("/health")
async def health():
    return {"status": "ok"}
