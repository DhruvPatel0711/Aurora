import uuid
from datetime import datetime
from typing import Any

from pgvector.sqlalchemy import Vector
from sqlalchemy import (
    BigInteger,
    Computed,
    DateTime,
    ForeignKey,
    Identity,
    Index,
    String,
    Text,
    UniqueConstraint,
    func,
)
from sqlalchemy.dialects.postgresql import JSONB, TSVECTOR
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship

from app.users import current_id, current_or_none


class Base(DeclarativeBase):
    type_annotation_map = {datetime: DateTime(timezone=True)}


class User(Base):
    """An account. The first one (users.OWNER_ID) has no name or password until it is claimed."""

    __tablename__ = "users"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    username: Mapped[str | None] = mapped_column(String(30), unique=True)  # lower case
    password_hash: Mapped[str | None] = mapped_column(String(200))
    created_at: Mapped[datetime] = mapped_column(server_default=func.now())
    privacy_page: Mapped[int | None]  # the version agreed to (own_keys.PAGE); own keys need it


class LoginTry(Base):
    """A wrong password or a new account, counted per address to slow down guessing."""

    __tablename__ = "login_tries"

    id: Mapped[int] = mapped_column(BigInteger, Identity(), primary_key=True)
    address: Mapped[str] = mapped_column(String(60), index=True)
    at: Mapped[datetime] = mapped_column(server_default=func.clock_timestamp())


class TokenSpend(Base):
    """Tokens sent to a rate-limited model in the last minute (llm.MinuteBudget)."""

    __tablename__ = "token_spend"

    id: Mapped[int] = mapped_column(BigInteger, Identity(), primary_key=True)
    model: Mapped[str] = mapped_column(String(100), index=True)
    tokens: Mapped[float]
    at: Mapped[datetime] = mapped_column(server_default=func.clock_timestamp())


class ModelUse(Base):
    """One request that calls a model, counted per person for an hour (limits.py)."""

    __tablename__ = "model_use"

    id: Mapped[int] = mapped_column(BigInteger, Identity(), primary_key=True)
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    at: Mapped[datetime] = mapped_column(server_default=func.clock_timestamp())


class OwnKey(Base):
    """A person's own API key, encrypted (own_keys.py). It only ever goes to its address."""

    __tablename__ = "own_keys"
    __table_args__ = (UniqueConstraint("user_id", "name"),)

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True, default=current_id
    )
    name: Mapped[str] = mapped_column(String(40))
    address: Mapped[str] = mapped_column(String(500))
    secret: Mapped[bytes]
    day_limit: Mapped[int | None]  # calls in 24 hours; None is no limit
    created_at: Mapped[datetime] = mapped_column(server_default=func.clock_timestamp())


class OwnKeyCall(Base):
    """One call made with an own key, kept for a day to count against its limit."""

    __tablename__ = "own_key_calls"

    id: Mapped[int] = mapped_column(BigInteger, Identity(), primary_key=True)
    key_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("own_keys.id", ondelete="CASCADE"), index=True
    )
    at: Mapped[datetime] = mapped_column(server_default=func.clock_timestamp())


class NeedChoice(Base):
    """Which own key and model answer one need (own_keys.NEEDS). No row: the shared models."""

    __tablename__ = "need_choices"

    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), primary_key=True, default=current_id
    )
    need: Mapped[str] = mapped_column(String(20), primary_key=True)
    key_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("own_keys.id", ondelete="CASCADE"), index=True
    )
    model: Mapped[str] = mapped_column(String(100))


class LoginSession(Base):
    """One logged-in browser. The cookie holds the token; only its hash is kept here."""

    __tablename__ = "login_sessions"

    token_hash: Mapped[str] = mapped_column(String(64), primary_key=True)
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    created_at: Mapped[datetime] = mapped_column(server_default=func.now())
    expires_at: Mapped[datetime]


class Conversation(Base):
    __tablename__ = "conversations"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True, default=current_id
    )
    title: Mapped[str] = mapped_column(String(200))
    langgraph_thread_id: Mapped[str | None]
    created_at: Mapped[datetime] = mapped_column(server_default=func.now())
    # Set by hand with each answer: pinning a chat or reading it must not move it to "Today".
    updated_at: Mapped[datetime] = mapped_column(server_default=func.now())
    pinned: Mapped[bool] = mapped_column(default=False, server_default="false")
    seen_at: Mapped[datetime] = mapped_column(server_default=func.now())  # last read by the learner
    # An answer is being written until this time at most; a crash cannot leave it on for good.
    answering_until: Mapped[datetime | None]
    reflected_count: Mapped[int] = mapped_column(
        default=0, server_default="0"
    )  # messages the memory keeper has read

    messages: Mapped[list["Message"]] = relationship(
        back_populates="conversation", cascade="all, delete-orphan", order_by="Message.created_at"
    )


class Message(Base):
    __tablename__ = "messages"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    conversation_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("conversations.id", ondelete="CASCADE"), index=True
    )
    role: Mapped[str] = mapped_column(String(20))  # user | assistant
    content: Mapped[str] = mapped_column(Text)
    agent: Mapped[str | None] = mapped_column(String(50))
    provider: Mapped[str | None] = mapped_column(String(20))
    model: Mapped[str | None] = mapped_column(String(100))
    fallback_used: Mapped[bool] = mapped_column(default=False)
    sources: Mapped[Any | None] = mapped_column(JSONB)  # cited chunks for RAG answers
    activity: Mapped[Any | None] = mapped_column(JSONB)  # what the agents did for this reply
    lesson: Mapped[Any | None] = mapped_column(JSONB)  # animated lesson scene shown with the reply
    images: Mapped[Any | None] = mapped_column(
        JSONB
    )  # pictures the learner attached: mime + base64
    cards: Mapped[Any | None] = mapped_column(
        JSONB
    )  # interactive cards (quiz, practice, maths, document)
    # the learner's rating: {"vote": "up" | "down", "reasons": [...]}
    feedback: Mapped[Any | None] = mapped_column(JSONB(none_as_null=True))
    created_at: Mapped[datetime] = mapped_column(server_default=func.now())

    conversation: Mapped[Conversation] = relationship(back_populates="messages")


class LlmCall(Base):
    __tablename__ = "llm_calls"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True, default=current_or_none
    )
    task: Mapped[str] = mapped_column(String(50))
    agent: Mapped[str | None] = mapped_column(String(50))
    provider: Mapped[str] = mapped_column(String(20))
    model: Mapped[str] = mapped_column(String(100))
    own_key: Mapped[bool] = mapped_column(default=False, server_default="false")
    prompt_name: Mapped[str | None] = mapped_column(String(100))
    prompt_hash: Mapped[str | None] = mapped_column(String(16))
    input: Mapped[Any] = mapped_column(JSONB)
    output: Mapped[str | None] = mapped_column(Text)
    tokens_in: Mapped[int | None]
    tokens_out: Mapped[int | None]
    latency_ms: Mapped[int]
    fallback_used: Mapped[bool] = mapped_column(default=False)
    error: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(server_default=func.now(), index=True)


class LearnerProfile(Base):
    """What the Tutor knows about a learner: one row each, editable by the learner."""

    __tablename__ = "learner_profile"

    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), primary_key=True, default=current_id
    )
    level_notes: Mapped[str] = mapped_column(Text, default="", server_default="")
    goals: Mapped[str] = mapped_column(Text, default="", server_default="")
    # {topic: {"mastery": 0..1, "evidence": n, "last_seen": iso}}
    topics: Mapped[Any] = mapped_column(JSONB, default=dict, server_default="{}")
    # [{"id": uuid, "topic": str, "text": str, "seen": iso}]
    misconceptions: Mapped[Any] = mapped_column(JSONB, default=list, server_default="[]")
    interests: Mapped[Any] = mapped_column(JSONB, default=list, server_default="[]")
    name: Mapped[str] = mapped_column(Text, default="", server_default="")  # what to call them
    style: Mapped[str] = mapped_column(
        Text, default="", server_default=""
    )  # brief|balanced|thorough
    language: Mapped[str] = mapped_column(Text, default="", server_default="")
    # the memory keeper's short notes on how this learner learns (not what they studied)
    about: Mapped[str] = mapped_column(Text, default="", server_default="")
    updated_at: Mapped[datetime] = mapped_column(server_default=func.now(), onupdate=func.now())


class Observation(Base):
    """One thing noticed about the learner: the evidence behind the profile."""

    __tablename__ = "observations"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True, default=current_id
    )
    conversation_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("conversations.id", ondelete="SET NULL"), index=True
    )
    kind: Mapped[str] = mapped_column(String(30))  # quiz | misconception | topic | interest
    topic: Mapped[str | None] = mapped_column(String(200))
    detail: Mapped[str] = mapped_column(Text)
    score: Mapped[float | None]
    created_at: Mapped[datetime] = mapped_column(server_default=func.now(), index=True)


EMBEDDING_DIM = 768  # nomic-embed-text


class Board(Base):
    """A chat's canvas: one JSON document of blocks, connectors and the view, saved whole."""

    __tablename__ = "boards"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    conversation_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("conversations.id", ondelete="CASCADE"), unique=True
    )
    title: Mapped[str] = mapped_column(String(200))
    doc: Mapped[Any] = mapped_column(JSONB)
    version: Mapped[int] = mapped_column(default=1)
    updated_at: Mapped[datetime] = mapped_column(server_default=func.now(), onupdate=func.now())


class BoardSnapshot(Base):
    """A restore point of a board."""

    __tablename__ = "board_snapshots"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    board_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("boards.id", ondelete="CASCADE"), index=True
    )
    reason: Mapped[str] = mapped_column(String(20))  # tutor | timer | manual | migration
    doc: Mapped[Any] = mapped_column(JSONB)
    created_at: Mapped[datetime] = mapped_column(server_default=func.now())


class Flashcard(Base):
    """A review card from a quiz or practice block on a board; FSRS state decides when it is due."""

    __tablename__ = "flashcards"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    board_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("boards.id", ondelete="CASCADE"), index=True
    )
    block_id: Mapped[str] = mapped_column(String(40))
    item: Mapped[int] = mapped_column(default=0)  # which problem of a practice block
    front: Mapped[str] = mapped_column(Text)
    back: Mapped[str] = mapped_column(Text)
    topic: Mapped[str] = mapped_column(String(200), default="")
    state: Mapped[Any | None] = mapped_column(JSONB)  # FSRS card state from the page (ts-fsrs)
    due: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), index=True
    )


class SavedScene(Base):
    """A visual the tutor built, kept so the same topic can be shown again without generating it."""

    __tablename__ = "saved_scenes"
    __table_args__ = (UniqueConstraint("user_id", "digest"),)  # same scene saved once

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True, default=current_id
    )
    title: Mapped[str] = mapped_column(String(200))
    kit: Mapped[str] = mapped_column(String(40), default="")
    digest: Mapped[str] = mapped_column(String(64))
    scene: Mapped[Any] = mapped_column(JSONB)
    created_at: Mapped[datetime] = mapped_column(server_default=func.now())


class ConversationDocument(Base):
    """Which materials a conversation may use: its own uploads and library items added to it."""

    __tablename__ = "conversation_documents"

    conversation_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("conversations.id", ondelete="CASCADE"), primary_key=True
    )
    document_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("documents.id", ondelete="CASCADE"), primary_key=True
    )
    created_at: Mapped[datetime] = mapped_column(server_default=func.now())


class Document(Base):
    __tablename__ = "documents"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True, default=current_id
    )
    kind: Mapped[str] = mapped_column(String(20))  # pdf | docx | pptx | text | html | url
    title: Mapped[str] = mapped_column(String(300))
    source: Mapped[str] = mapped_column(String(1000))  # original file name or URL
    stored_path: Mapped[str | None] = mapped_column(String(500))
    status: Mapped[str] = mapped_column(String(20), default="processing")
    error: Mapped[str | None] = mapped_column(Text)
    n_chunks: Mapped[int] = mapped_column(default=0)
    work_after: Mapped[datetime | None]  # the queue of files to read: see rag/jobs.py
    attempts: Mapped[int] = mapped_column(default=0, server_default="0")
    created_at: Mapped[datetime] = mapped_column(server_default=func.now())

    chunks: Mapped[list["Chunk"]] = relationship(
        back_populates="document", cascade="all, delete-orphan", passive_deletes=True
    )


class Chunk(Base):
    __tablename__ = "chunks"
    __table_args__ = (
        Index("ix_chunks_tsv", "tsv", postgresql_using="gin"),
        Index(
            "ix_chunks_embedding",
            "embedding",
            postgresql_using="hnsw",
            postgresql_with={"m": 16, "ef_construction": 64},
            postgresql_ops={"embedding": "vector_cosine_ops"},
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    document_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("documents.id", ondelete="CASCADE"), index=True
    )
    ordinal: Mapped[int]
    heading_path: Mapped[str] = mapped_column(Text, default="")
    page: Mapped[int | None]
    text: Mapped[str] = mapped_column(Text)
    token_count: Mapped[int]
    tsv: Mapped[Any] = mapped_column(
        TSVECTOR, Computed("to_tsvector('english', text)", persisted=True)
    )
    embedding: Mapped[Any] = mapped_column(Vector(EMBEDDING_DIM))

    document: Mapped[Document] = relationship(back_populates="chunks")
