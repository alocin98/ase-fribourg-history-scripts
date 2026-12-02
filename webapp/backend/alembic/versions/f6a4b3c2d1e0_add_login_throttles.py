"""Add shared login throttle counters."""

import sqlalchemy as sa

from alembic import op

revision = "f6a4b3c2d1e0"
down_revision = "83556299530d"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "login_throttles",
        sa.Column("key", sa.String(320), primary_key=True),
        sa.Column("attempts", sa.Integer(), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_login_throttles_expires_at", "login_throttles", ["expires_at"])


def downgrade() -> None:
    op.drop_table("login_throttles")
