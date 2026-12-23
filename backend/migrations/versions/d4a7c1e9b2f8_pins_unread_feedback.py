"""Pinned chats, when a chat was last read, and the learner's rating of an answer.

Revision ID: d4a7c1e9b2f8
Revises: c7e2a9d4b1f6
"""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision = "d4a7c1e9b2f8"
down_revision = "c7e2a9d4b1f6"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "conversations", sa.Column("pinned", sa.Boolean(), nullable=False, server_default="false")
    )
    # now(): every chat that exists today counts as read
    op.add_column(
        "conversations",
        sa.Column(
            "seen_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
    )
    op.add_column("messages", sa.Column("feedback", JSONB(), nullable=True))


def downgrade() -> None:
    op.drop_column("messages", "feedback")
    op.drop_column("conversations", "seen_at")
    op.drop_column("conversations", "pinned")
