-- A deleted account keeps its row, without name, email or password, because
-- sales figures and entry records point at it.
ALTER TABLE users ADD COLUMN deleted_at timestamptz;
