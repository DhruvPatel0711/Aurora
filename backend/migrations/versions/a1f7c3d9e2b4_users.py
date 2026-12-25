"""Accounts: users, login sessions, and an owner on everything personal.

What exists today goes to the first account (a fixed id). It has no name or password until
someone signs up on the computer running the tutor.

Revision ID: a1f7c3d9e2b4
Revises: e6b3f8a2c5d1
"""

import sqlalchemy as sa
from alembic import op

revision = "a1f7c3d9e2b4"
down_revision = "e6b3f8a2c5d1"
branch_labels = None
depends_on = None

OWNER = "00000000-0000-0000-0000-000000000001"
OWNED = ("conversations", "documents", "observations", "saved_scenes", "learner_profile")


def upgrade() -> None:
    now = sa.func.now()
    op.create_table(
        "users",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("username", sa.String(30), unique=True),
        sa.Column("password_hash", sa.String(200)),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=now),
    )
    op.create_table(
        "login_sessions",
        sa.Column("token_hash", sa.String(64), primary_key=True),
        sa.Column("user_id", sa.Uuid(), nullable=False, index=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=now),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
    )
    op.execute(f"INSERT INTO users (id) VALUES ('{OWNER}')")
    for table in (*OWNED, "llm_calls"):
        op.add_column(table, sa.Column("user_id", sa.Uuid(), nullable=True))
        op.execute(f"UPDATE {table} SET user_id = '{OWNER}'")
        if table != "llm_calls":  # a call made by no one in particular is still logged
            op.alter_column(table, "user_id", nullable=False)
        op.create_foreign_key(
            f"{table}_user_id_fkey", table, "users", ["user_id"], ["id"], ondelete="CASCADE"
        )
        if table != "learner_profile":
            op.create_index(f"ix_{table}_user_id", table, ["user_id"])
    # one profile per person instead of the one row with id 1
    op.drop_constraint("learner_profile_pkey", "learner_profile", type_="primary")
    op.drop_column("learner_profile", "id")
    op.create_primary_key("learner_profile_pkey", "learner_profile", ["user_id"])
    # two people may keep the same visual
    op.drop_constraint("saved_scenes_digest_key", "saved_scenes", type_="unique")
    op.create_unique_constraint(
        "saved_scenes_user_id_digest_key", "saved_scenes", ["user_id", "digest"]
    )


def downgrade() -> None:
    """Back to one learner: only the first account's data is kept."""
    for table in (*OWNED, "llm_calls"):
        op.execute(f"DELETE FROM {table} WHERE user_id <> '{OWNER}'")
    op.drop_constraint("saved_scenes_user_id_digest_key", "saved_scenes", type_="unique")
    op.create_unique_constraint("saved_scenes_digest_key", "saved_scenes", ["digest"])
    op.drop_constraint("learner_profile_pkey", "learner_profile", type_="primary")
    op.add_column(
        "learner_profile", sa.Column("id", sa.Integer(), nullable=False, server_default="1")
    )
    op.alter_column("learner_profile", "id", server_default=None)
    op.create_primary_key("learner_profile_pkey", "learner_profile", ["id"])
    for table in (*OWNED, "llm_calls"):
        op.drop_column(table, "user_id")
    op.drop_table("login_sessions")
    op.drop_table("users")
