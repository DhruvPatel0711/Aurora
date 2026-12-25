"""State every server process shares: failed logins, tokens spent, who is answering, files to read.

Revision ID: b8e2d4c6a1f3
Revises: a1f7c3d9e2b4
"""

import sqlalchemy as sa
from alembic import op

revision = "b8e2d4c6a1f3"
down_revision = "a1f7c3d9e2b4"
branch_labels = None
depends_on = None

TIME = sa.DateTime(timezone=True)


def upgrade() -> None:
    now = sa.func.clock_timestamp()
    op.create_table(
        "login_tries",
        sa.Column("id", sa.BigInteger(), sa.Identity(), primary_key=True),
        sa.Column("address", sa.String(60), nullable=False, index=True),
        sa.Column("at", TIME, nullable=False, server_default=now),
    )
    op.create_table(
        "token_spend",
        sa.Column("id", sa.BigInteger(), sa.Identity(), primary_key=True),
        sa.Column("model", sa.String(100), nullable=False, index=True),
        sa.Column("tokens", sa.Float(), nullable=False),
        sa.Column("at", TIME, nullable=False, server_default=now),
    )
    op.add_column("conversations", sa.Column("answering_until", TIME))
    op.add_column("documents", sa.Column("work_after", TIME))
    op.add_column(
        "documents", sa.Column("attempts", sa.Integer(), nullable=False, server_default="0")
    )
    # files whose reading a restart cut short, before there was a queue
    op.execute("UPDATE documents SET work_after = now() WHERE status = 'processing'")


def downgrade() -> None:
    op.drop_column("documents", "attempts")
    op.drop_column("documents", "work_after")
    op.drop_column("conversations", "answering_until")
    op.drop_table("token_spend")
    op.drop_table("login_tries")
