"""How many model requests one person may make, so nobody can use up the quota everyone shares.

Counted in the database when a request is accepted, before any model is called: `llm_calls` would
miss answers that were stopped, and two server processes must share one count.
"""

import math

from fastapi import HTTPException
from sqlalchemy import delete, func, insert, select, text

from app.config import settings
from app.db import engine
from app.models import ModelUse
from app.users import current_id

HOUR = 3600


async def wait_needed() -> str | None:
    """Count one request for the current user, or say in plain words when they can ask again."""
    limit, user = settings.questions_per_hour, current_id()
    if limit <= 0:
        return None
    mine = ModelUse.user_id == user
    async with engine.begin() as db:
        # one at a time per person: two tabs must not both take the last place
        await db.execute(text("SELECT pg_advisory_xact_lock(hashtext(:u))"), {"u": f"use {user}"})
        age = func.extract("epoch", func.clock_timestamp() - ModelUse.at)
        await db.execute(delete(ModelUse).where(mine, age >= HOUR))
        used, oldest = (await db.execute(select(func.count(), func.max(age)).where(mine))).one()
        if used < limit:
            await db.execute(insert(ModelUse).values(user_id=user))
            return None
    minutes = max(1, math.ceil((HOUR - float(oldest)) / 60))
    return (
        f"You have used your {limit} questions for this hour. Try again in {minutes} "
        f"minute{'' if minutes == 1 else 's'}."
    )


async def count_request() -> None:
    """For HTTP routes that call a model."""
    if message := await wait_needed():
        raise HTTPException(429, message)
