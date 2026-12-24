from alembic import op

revision = "0003"
down_revision = "0002"


def upgrade() -> None:
    op.execute("""
    CREATE TABLE fans (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      phone text NOT NULL UNIQUE,
      created_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE TABLE sign_in_codes (
      phone text PRIMARY KEY,
      code_hash text NOT NULL,
      expires_at timestamptz NOT NULL,
      tries int NOT NULL DEFAULT 0,
      sent_at timestamptz NOT NULL DEFAULT clock_timestamp(),
      sends int NOT NULL DEFAULT 1,
      sends_since timestamptz NOT NULL DEFAULT clock_timestamp()
    );
    CREATE TABLE sessions (
      token_hash text PRIMARY KEY,
      fan_id uuid NOT NULL REFERENCES fans ON DELETE CASCADE,
      expires_at timestamptz NOT NULL
    );

    -- Orders from before accounts go to one number that can never sign in.
    INSERT INTO fans (phone) SELECT 'before-accounts' WHERE EXISTS (SELECT 1 FROM holds);
    ALTER TABLE holds DROP COLUMN line_place, DROP COLUMN token_hash,
      ADD COLUMN fan_id uuid REFERENCES fans;
    UPDATE holds SET fan_id = (SELECT id FROM fans);
    ALTER TABLE holds ALTER COLUMN fan_id SET NOT NULL;
    CREATE INDEX holds_by_fan ON holds (fan_id);

    -- Places in line belonged to a browser, not a person, so nobody can claim the old ones.
    DELETE FROM line_places;
    ALTER TABLE line_places DROP COLUMN token_hash,
      ADD COLUMN fan_id uuid NOT NULL REFERENCES fans ON DELETE CASCADE,
      ADD PRIMARY KEY (event_id, fan_id);
    CREATE INDEX line_places_by_fan ON line_places (fan_id);

    ALTER TABLE events
      ADD COLUMN city text NOT NULL DEFAULT '',
      ADD COLUMN details text NOT NULL DEFAULT '',
      ADD COLUMN about text NOT NULL DEFAULT '';
    """)


def downgrade() -> None:
    raise NotImplementedError("tickets would lose their owners")
