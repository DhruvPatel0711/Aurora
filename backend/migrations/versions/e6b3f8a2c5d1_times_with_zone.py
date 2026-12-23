"""Times with a zone on the four tables that stored them without one.

They held the database's local time, which the browser then read as UTC (5.5 hours ahead in India).

Revision ID: e6b3f8a2c5d1
Revises: d4a7c1e9b2f8
"""

from alembic import op

revision = "e6b3f8a2c5d1"
down_revision = "d4a7c1e9b2f8"
branch_labels = None
depends_on = None

COLUMNS = [
    ("boards", "updated_at"),
    ("board_snapshots", "created_at"),
    ("conversation_documents", "created_at"),
    ("saved_scenes", "created_at"),
]


def _change(kind: str) -> None:
    # AT TIME ZONE turns local time into a moment on the way up, and back again on the way down
    for table, column in COLUMNS:
        op.execute(
            f"ALTER TABLE {table} ALTER COLUMN {column} TYPE {kind} "
            f"USING {column} AT TIME ZONE current_setting('TimeZone')"
        )


def upgrade() -> None:
    _change("timestamptz")


def downgrade() -> None:
    _change("timestamp")
