"""A throwaway account for the browser tests: prints its session token. `--remove` deletes it.
Made in the database, not by signing up: on a new computer that would claim the owner's account."""

import asyncio
import secrets
import sys
from datetime import UTC, datetime, timedelta
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))  # run from anywhere

from sqlalchemy import delete

from app.auth import _digest
from app.db import Session
from app.models import LoginSession, User

NAME = "zz-browser-tests"


async def main(remove: bool) -> None:
    async with Session() as db:
        await db.execute(delete(User).where(User.username == NAME))
        if not remove:
            user = User(username=NAME)
            db.add(user)
            await db.flush()
            token = secrets.token_urlsafe(32)
            soon = datetime.now(UTC) + timedelta(hours=1)
            db.add(LoginSession(token_hash=_digest(token), user_id=user.id, expires_at=soon))
            print(token)
        await db.commit()


if __name__ == "__main__":
    asyncio.run(main("--remove" in sys.argv))
