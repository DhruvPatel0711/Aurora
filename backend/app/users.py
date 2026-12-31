"""Who the current work is for, and the rule that nobody reads another person's data.

The signed-in user is held in a context variable, set once per request, socket or script. Every
ORM query is then narrowed to that user in one place (`only_mine`), so a route cannot forget to
filter: another person's chat looks the same as one that does not exist. Work with no user set
fails instead of seeing everything.
"""

import uuid
from collections.abc import Generator
from contextlib import contextmanager
from contextvars import ContextVar

from sqlalchemy.orm import ORMExecuteState, with_loader_criteria

# The first account. It owns what was made before there were accounts, and this computer's settings.
OWNER_ID = uuid.UUID(int=1)

_user: ContextVar[uuid.UUID | None] = ContextVar("user", default=None)


def current_or_none() -> uuid.UUID | None:
    return _user.get()


def current_id() -> uuid.UUID:
    user = _user.get()
    if user is None:
        raise RuntimeError("no user is set: sign in, or wrap a script in acting_as()")
    return user


def become(user_id: uuid.UUID) -> None:
    """For the rest of this request or socket (each has its own context)."""
    _user.set(user_id)


@contextmanager
def acting_as(user_id: uuid.UUID) -> Generator[None]:
    token = _user.set(user_id)
    try:
        yield
    finally:
        _user.reset(token)


def only_mine(state: ORMExecuteState) -> None:
    """Add "and it belongs to the current user" to every ORM select, update and delete."""
    if state.is_column_load or state.is_relationship_load:
        return  # follows from an object that already passed this check
    from sqlalchemy import select

    from app import models as m

    direct = (m.Conversation, m.Document, m.Observation, m.SavedScene, m.LearnerProfile)
    direct += (m.OwnKey, m.NeedChoice)
    by_parent = (m.Message, m.Board, m.ConversationDocument, m.BoardSnapshot, m.Flashcard, m.Chunk)
    by_parent += (m.OwnKeyCall,)
    user = _user.get()
    if user is None:
        if any(mapper.class_ in direct + by_parent for mapper in state.all_mappers):
            current_id()  # raises
        return

    conversations = m.Conversation.__table__
    documents = m.Document.__table__
    boards = m.Board.__table__
    own_keys = m.OwnKey.__table__
    my_chats = select(conversations.c.id).where(conversations.c.user_id == user)
    my_files = select(documents.c.id).where(documents.c.user_id == user)
    my_keys = select(own_keys.c.id).where(own_keys.c.user_id == user)
    my_boards = select(boards.c.id).where(boards.c.conversation_id.in_(my_chats))
    rules = [(model, model.user_id == user) for model in direct] + [
        (m.Message, m.Message.conversation_id.in_(my_chats)),
        (m.Board, m.Board.conversation_id.in_(my_chats)),
        (
            m.ConversationDocument,
            m.ConversationDocument.conversation_id.in_(my_chats)
            & m.ConversationDocument.document_id.in_(my_files),
        ),
        (m.BoardSnapshot, m.BoardSnapshot.board_id.in_(my_boards)),
        (m.Flashcard, m.Flashcard.board_id.in_(my_boards)),
        (m.Chunk, m.Chunk.document_id.in_(my_files)),
        (m.OwnKeyCall, m.OwnKeyCall.key_id.in_(my_keys)),
    ]
    state.statement = state.statement.options(
        *(with_loader_criteria(model, rule, include_aliases=True) for model, rule in rules)
    )
