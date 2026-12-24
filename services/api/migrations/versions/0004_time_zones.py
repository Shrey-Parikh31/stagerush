"""Each show runs on its own city's clock."""

from alembic import op

revision = "0004"
down_revision = "0003"


def upgrade() -> None:
    op.execute("ALTER TABLE events ADD COLUMN timezone text NOT NULL DEFAULT 'America/New_York'")


def downgrade() -> None:
    op.execute("ALTER TABLE events DROP COLUMN timezone")
