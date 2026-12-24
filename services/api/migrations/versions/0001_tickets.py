from alembic import op

revision = "0001"
down_revision = None


def upgrade() -> None:
    op.execute("""
    CREATE TABLE events (
      id text PRIMARY KEY,
      kind text NOT NULL CHECK (kind IN ('concert', 'movie')),
      title text NOT NULL,
      venue text NOT NULL,
      starts_at timestamptz NOT NULL
    );
    CREATE TABLE holds (
      id uuid PRIMARY KEY,
      token_hash text NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE TABLE seats (
      id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      event_id text NOT NULL REFERENCES events ON DELETE CASCADE,
      area text NOT NULL,
      number int NOT NULL,
      price_cents int NOT NULL CHECK (price_cents > 0),
      status text NOT NULL DEFAULT 'free' CHECK (status IN ('free', 'held', 'paying', 'sold')),
      hold_id uuid REFERENCES holds,
      held_until timestamptz,
      UNIQUE (event_id, area, number),
      CHECK ((status = 'free') = (hold_id IS NULL))
    );
    CREATE INDEX seats_by_hold ON seats (hold_id);
    CREATE TABLE orders (
      id uuid PRIMARY KEY,
      hold_id uuid NOT NULL REFERENCES holds,
      key text NOT NULL,
      fingerprint text NOT NULL,
      card text NOT NULL,
      status text NOT NULL CHECK (status IN ('pending', 'paid', 'failed')),
      total_cents int NOT NULL CHECK (total_cents >= 0),
      created_at timestamptz NOT NULL DEFAULT now(),
      UNIQUE (hold_id, key)
    );
    CREATE UNIQUE INDEX one_live_order_per_hold ON orders (hold_id)
      WHERE status IN ('pending', 'paid');
    CREATE INDEX pending_orders ON orders (created_at) WHERE status = 'pending';
    CREATE TABLE tickets (
      code text PRIMARY KEY,
      order_id uuid NOT NULL REFERENCES orders,
      seat_id bigint NOT NULL UNIQUE REFERENCES seats
    );
    CREATE INDEX tickets_by_order ON tickets (order_id);
    CREATE TABLE bank_charges (
      key uuid PRIMARY KEY,
      amount_cents int NOT NULL,
      approved boolean NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now()
    );
    """)


def downgrade() -> None:
    op.execute("DROP TABLE bank_charges, tickets, orders, seats, holds, events")
