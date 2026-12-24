from alembic import op

revision = "0002"
down_revision = "0001"


def upgrade() -> None:
    op.execute("""
    ALTER TABLE events
      ADD COLUMN on_sale_at timestamptz,
      ADD COLUMN room int CHECK (room > 0),
      ADD CHECK ((room IS NULL) = (on_sale_at IS NULL));
    CREATE TABLE line_places (
      token_hash text PRIMARY KEY,
      event_id text NOT NULL REFERENCES events ON DELETE CASCADE,
      place double precision NOT NULL,
      seen_at timestamptz NOT NULL DEFAULT clock_timestamp(),
      turn_until timestamptz
    );
    CREATE INDEX line_waiting ON line_places (event_id, place) WHERE turn_until IS NULL;
    CREATE INDEX line_shopping ON line_places (event_id, turn_until) WHERE turn_until IS NOT NULL;
    ALTER TABLE holds ADD COLUMN line_place text REFERENCES line_places ON DELETE CASCADE;
    CREATE INDEX holds_by_line_place ON holds (line_place);
    ALTER TABLE seats
      ADD COLUMN row_name text NOT NULL DEFAULT 'A',
      ADD COLUMN access text NOT NULL DEFAULT 'none'
        CHECK (access IN ('none', 'wheelchair', 'companion')),
      DROP CONSTRAINT seats_event_id_area_number_key,
      ADD UNIQUE (event_id, area, row_name, number);
    ALTER TABLE seats ALTER COLUMN row_name DROP DEFAULT;
    """)


def downgrade() -> None:
    raise NotImplementedError("rows would clash: run make reset on an older copy instead")
