"""Each account's own API keys, who answers what, and the answer to the privacy page.

Revision ID: d9b3f5a7c1e4
Revises: c4d7e1a9b2f6
"""

import sqlalchemy as sa
from alembic import op

revision = "d9b3f5a7c1e4"
down_revision = "c4d7e1a9b2f6"
branch_labels = None
depends_on = None


def upgrade() -> None:
    owner = lambda **kw: sa.Column(  # noqa: E731
        "user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, **kw
    )
    now = {"nullable": False, "server_default": sa.func.clock_timestamp()}
    op.add_column("users", sa.Column("privacy_page", sa.Integer(), nullable=True))
    op.add_column(
        "llm_calls",
        sa.Column("own_key", sa.Boolean(), nullable=False, server_default=sa.false()),
    )
    op.create_table(
        "own_keys",
        sa.Column("id", sa.Uuid(), primary_key=True),
        owner(index=True),
        sa.Column("name", sa.String(40), nullable=False),
        sa.Column("address", sa.String(500), nullable=False),
        sa.Column("secret", sa.LargeBinary(), nullable=False),
        sa.Column("day_limit", sa.Integer(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), **now),
        sa.UniqueConstraint("user_id", "name"),
    )
    op.create_table(
        "own_key_calls",
        sa.Column("id", sa.BigInteger(), sa.Identity(), primary_key=True),
        sa.Column(
            "key_id",
            sa.Uuid(),
            sa.ForeignKey("own_keys.id", ondelete="CASCADE"),
            nullable=False,
            index=True,
        ),
        sa.Column("at", sa.DateTime(timezone=True), **now),
    )
    op.create_table(
        "need_choices",
        owner(primary_key=True),
        sa.Column("need", sa.String(20), primary_key=True),
        sa.Column(
            "key_id",
            sa.Uuid(),
            sa.ForeignKey("own_keys.id", ondelete="CASCADE"),
            nullable=False,
            index=True,
        ),
        sa.Column("model", sa.String(100), nullable=False),
    )


def downgrade() -> None:
    op.drop_table("need_choices")
    op.drop_table("own_key_calls")
    op.drop_table("own_keys")
    op.drop_column("llm_calls", "own_key")
    op.drop_column("users", "privacy_page")
