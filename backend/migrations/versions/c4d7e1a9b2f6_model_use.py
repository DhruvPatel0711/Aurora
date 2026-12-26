"""Requests that call a model, counted per person for an hour (app/limits.py).

Revision ID: c4d7e1a9b2f6
Revises: b8e2d4c6a1f3
"""

import sqlalchemy as sa
from alembic import op

revision = "c4d7e1a9b2f6"
down_revision = "b8e2d4c6a1f3"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "model_use",
        sa.Column("id", sa.BigInteger(), sa.Identity(), primary_key=True),
        sa.Column(
            "user_id",
            sa.Uuid(),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
            index=True,
        ),
        sa.Column(
            "at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.clock_timestamp(),
        ),
    )


def downgrade() -> None:
    op.drop_table("model_use")
