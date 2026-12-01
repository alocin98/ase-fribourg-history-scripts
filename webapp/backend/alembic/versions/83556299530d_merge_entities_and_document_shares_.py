"""merge entities and document shares migrations

Revision ID: 83556299530d
Revises: 8d4e2b6f1a93, 9a1c4d7e6f20
Create Date: 2026-11-30 14:30:46.027186

"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = "83556299530d"
down_revision: Union[str, Sequence[str], None] = ("8d4e2b6f1a93", "9a1c4d7e6f20")
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    pass


def downgrade() -> None:
    """Downgrade schema."""
    pass
