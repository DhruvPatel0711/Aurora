"""The real backend for a benchmark: `python serve.py PORT`, run in the backend/ folder to measure.

Left out: the daily backup (it would write a dump of the test database into the real backups/) and
loading the voice model. Every response says how many queries it made and how long they took.
"""

import asyncio
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path.cwd()))

import uvicorn
from sqlalchemy import event

from app import main
from app.db import engine


async def nothing() -> None:
    pass


main.daily_backups = main.warm_voice = nothing
count, spent = 0, 0.0


@event.listens_for(engine.sync_engine, "before_cursor_execute")
def before(conn, cursor, statement, parameters, context, many):
    context.bench_start = time.perf_counter()


@event.listens_for(engine.sync_engine, "after_cursor_execute")
def after(conn, cursor, statement, parameters, context, many):
    global count, spent
    if "work_after" in statement and "SKIP LOCKED" in statement:
        return  # the file queue looks every second, whatever the request is
    count += 1
    spent += (time.perf_counter() - context.bench_start) * 1000


async def app(scope, receive, send):
    if scope["type"] != "http":
        return await main.app(scope, receive, send)
    first, before_ms = count, spent

    async def told(message):
        if message["type"] == "http.response.start":
            message["headers"] = [
                *message["headers"],
                (b"x-bench-queries", str(count - first).encode()),
                (b"x-bench-sql-ms", f"{spent - before_ms:.2f}".encode()),
            ]
        await send(message)

    await main.app(scope, receive, told)


if __name__ == "__main__":
    loop = asyncio.SelectorEventLoop()  # psycopg cannot use Windows' default loop
    config = uvicorn.Config(app, host="127.0.0.1", port=int(sys.argv[1]), log_level="warning")
    loop.run_until_complete(uvicorn.Server(config).serve())
