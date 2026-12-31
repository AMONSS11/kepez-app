-- Kəpəz ticketing schema.
-- Money is stored in qəpik (1 ₼ = 100 qəpik). Times are timestamptz.

CREATE TABLE users (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email         text NOT NULL,
  password_hash text NOT NULL,
  full_name     text NOT NULL CHECK (length(full_name) BETWEEN 2 AND 80),
  role          text NOT NULL DEFAULT 'fan' CHECK (role IN ('fan', 'gate', 'cashier', 'manager', 'admin')),
  is_active     boolean NOT NULL DEFAULT true,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX users_email_key ON users (lower(email));

-- Only a hash of the session token is kept, so a leaked table cannot be used to log in.
CREATE TABLE sessions (
  token_hash bytea PRIMARY KEY,
  user_id    uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL
);
CREATE INDEX sessions_user_idx ON sessions (user_id);
CREATE INDEX sessions_expiry_idx ON sessions (expires_at);

CREATE TABLE sectors (
  id    text PRIMARY KEY CHECK (id ~ '^[A-Z0-9]{1,8}$'),
  tier  text NOT NULL,
  map_x integer NOT NULL,
  map_y integer NOT NULL,
  map_w integer NOT NULL CHECK (map_w > 0),
  map_h integer NOT NULL CHECK (map_h > 0)
);

-- Row and seat labels are separate from the grid position, so the club can
-- renumber seats later without breaking anything that points at them.
CREATE TABLE seats (
  id         integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  sector_id  text NOT NULL REFERENCES sectors (id),
  row_label  text NOT NULL,
  seat_label text NOT NULL,
  grid_row   integer NOT NULL CHECK (grid_row >= 0),
  grid_col   integer NOT NULL CHECK (grid_col >= 0),
  UNIQUE (sector_id, row_label, seat_label),
  UNIQUE (sector_id, grid_row, grid_col)
);

CREATE TABLE matches (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  competition    text NOT NULL DEFAULT '',
  home_team      text NOT NULL CHECK (home_team <> ''),
  away_team      text NOT NULL CHECK (away_team <> ''),
  venue          text NOT NULL DEFAULT '',
  kickoff_at     timestamptz,
  status         text NOT NULL DEFAULT 'draft'
                 CHECK (status IN ('draft', 'scheduled', 'on_sale', 'sales_closed', 'finished', 'cancelled')),
  home_score     smallint CHECK (home_score >= 0),
  away_score     smallint CHECK (away_score >= 0),
  notes          text NOT NULL DEFAULT '',
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  CHECK ((home_score IS NULL) = (away_score IS NULL))
);
CREATE INDEX matches_kickoff_idx ON matches (kickoff_at);

CREATE TABLE match_sectors (
  match_id    uuid NOT NULL REFERENCES matches (id) ON DELETE CASCADE,
  sector_id   text NOT NULL REFERENCES sectors (id),
  price_qepik integer NOT NULL CHECK (price_qepik >= 0),
  is_open     boolean NOT NULL DEFAULT false,
  PRIMARY KEY (match_id, sector_id)
);

CREATE TABLE seat_blocks (
  match_id   uuid NOT NULL REFERENCES matches (id) ON DELETE CASCADE,
  seat_id    integer NOT NULL REFERENCES seats (id),
  created_by uuid REFERENCES users (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (match_id, seat_id)
);

CREATE TABLE bookings (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reference      text NOT NULL UNIQUE,
  user_id        uuid NOT NULL REFERENCES users (id),
  match_id       uuid NOT NULL REFERENCES matches (id),
  status         text NOT NULL DEFAULT 'held'
                 CHECK (status IN ('held', 'awaiting_payment', 'confirmed', 'cancelled', 'expired')),
  total_qepik    integer NOT NULL CHECK (total_qepik >= 0),
  payment_method text CHECK (payment_method IN ('demo', 'cashdesk')),
  expires_at     timestamptz,
  created_at     timestamptz NOT NULL DEFAULT now(),
  confirmed_at   timestamptz,
  closed_at      timestamptz,
  UNIQUE (id, match_id),
  -- A booking that still waits for the fan or for money must have a deadline.
  CHECK ((status IN ('held', 'awaiting_payment')) = (expires_at IS NOT NULL)),
  CHECK (status <> 'confirmed' OR (confirmed_at IS NOT NULL AND payment_method IS NOT NULL))
);
CREATE INDEX bookings_user_idx ON bookings (user_id, created_at DESC);
CREATE INDEX bookings_match_idx ON bookings (match_id, status);
CREATE INDEX bookings_expiry_idx ON bookings (expires_at) WHERE expires_at IS NOT NULL;

CREATE TABLE tickets (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id  uuid NOT NULL,
  match_id    uuid NOT NULL,
  seat_id     integer NOT NULL REFERENCES seats (id),
  price_qepik integer NOT NULL CHECK (price_qepik >= 0),
  status      text NOT NULL DEFAULT 'held' CHECK (status IN ('held', 'valid', 'used', 'void')),
  used_at     timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now(),
  -- A ticket always belongs to the same match as its booking.
  FOREIGN KEY (booking_id, match_id) REFERENCES bookings (id, match_id),
  CHECK ((status = 'used') = (used_at IS NOT NULL))
);
CREATE INDEX tickets_booking_idx ON tickets (booking_id);

-- The rule that makes double booking impossible: at most one live ticket per
-- seat per match, enforced by the database whatever the application does.
CREATE UNIQUE INDEX one_live_ticket_per_seat ON tickets (match_id, seat_id) WHERE status <> 'void';

CREATE TABLE ticket_scans (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  ticket_id  uuid REFERENCES tickets (id),
  match_id   uuid REFERENCES matches (id),
  result     text NOT NULL
             CHECK (result IN ('accepted', 'already_used', 'wrong_match', 'unpaid', 'cancelled', 'match_closed', 'invalid')),
  gate       text NOT NULL DEFAULT '',
  scanned_by uuid NOT NULL REFERENCES users (id),
  scanned_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ticket_scans_match_idx ON ticket_scans (match_id, id DESC);
-- Second lock on one-time entry: a ticket can have one accepted scan, ever.
CREATE UNIQUE INDEX one_accepted_scan_per_ticket ON ticket_scans (ticket_id) WHERE result = 'accepted';

CREATE TABLE audit_log (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor_id   uuid REFERENCES users (id),
  action     text NOT NULL,
  entity     text NOT NULL,
  entity_id  text NOT NULL,
  details    jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE news (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug         text NOT NULL UNIQUE,
  title        text NOT NULL CHECK (title <> ''),
  summary      text NOT NULL DEFAULT '',
  body         text NOT NULL DEFAULT '',
  status       text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published')),
  published_at timestamptz,
  author_id    uuid REFERENCES users (id),
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  CHECK (status <> 'published' OR published_at IS NOT NULL)
);
CREATE INDEX news_published_idx ON news (published_at DESC) WHERE status = 'published';

-- Counters for login and booking limits. Losing them in a crash is harmless.
CREATE UNLOGGED TABLE rate_limits (
  key          text PRIMARY KEY,
  window_start timestamptz NOT NULL,
  hits         integer NOT NULL
);

-- Entry and admin logs can be added to but never rewritten.
CREATE FUNCTION forbid_log_changes() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% is append-only', TG_TABLE_NAME;
END $$;

CREATE TRIGGER ticket_scans_append_only BEFORE UPDATE OR DELETE ON ticket_scans
  FOR EACH ROW EXECUTE FUNCTION forbid_log_changes();
CREATE TRIGGER audit_log_append_only BEFORE UPDATE OR DELETE ON audit_log
  FOR EACH ROW EXECUTE FUNCTION forbid_log_changes();
