"""Set a new password for someone who forgot theirs. There is no email, so it is done here, on the
computer running the tutor. It logs that person out everywhere.

    uv run python scripts/reset_password.py USERNAME     # from backend/
"""

import asyncio
import sys
from getpass import getpass
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))  # run from anywhere

from sqlalchemy import select

from app.auth import set_password
from app.db import Session
from app.models import User


async def main(username: str) -> str:
    async with Session() as db:
        user = await db.scalar(select(User).where(User.username == username.strip().lower()))
        if user is None:
            return "No account has that username."
        password = getpass("New password (at least 8 characters): ")
        if len(password) < 8 or password != getpass("Again: "):
            return "Not changed: too short, or the two did not match."
        await set_password(db, user, password)
        await db.commit()
        return "Changed. Log in with the new password."


if __name__ == "__main__":
    print(asyncio.run(main(sys.argv[1])) if len(sys.argv) == 2 else __doc__)
