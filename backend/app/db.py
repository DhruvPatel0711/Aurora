from sqlalchemy import event, orm
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.config import settings
from app.users import only_mine


class OwnedSession(orm.Session):
    """A session that only sees the current user's rows (see users.py)."""


event.listen(OwnedSession, "do_orm_execute", only_mine)

engine = create_async_engine(settings.database_url, pool_pre_ping=True)
Session = async_sessionmaker(
    engine, expire_on_commit=False, class_=AsyncSession, sync_session_class=OwnedSession
)
