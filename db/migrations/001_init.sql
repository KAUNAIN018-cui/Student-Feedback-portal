-- 001_init: feedback + contact_messages.
-- Applied once by db/migrate.js (tracked in schema_migrations), inside a transaction.

-- pg_trgm lets "search anywhere in the text" (ILIKE '%term%') use an index.
-- Available on Supabase and stock Postgres 16.
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- Keeps updated_at correct no matter which query updates a row.
CREATE OR REPLACE FUNCTION set_updated_at() RETURNS trigger AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TABLE IF NOT EXISTS feedback (
  -- integer (not bigint) so node-postgres returns a JS number, not a string.
  id              integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  full_name       text        NOT NULL CHECK (char_length(btrim(full_name)) BETWEEN 1 AND 100),
  course_name     text        NOT NULL CHECK (char_length(btrim(course_name)) BETWEEN 1 AND 150),
  instructor_name text        NOT NULL CHECK (char_length(btrim(instructor_name)) BETWEEN 1 AND 100),
  rating          smallint    NOT NULL CHECK (rating BETWEEN 1 AND 5),
  feedback        text        NOT NULL CHECK (char_length(feedback) BETWEEN 10 AND 1000),
  -- SHA-256 hex of the edit token. The raw token is never stored; the CHECK
  -- rejects anything that is not a 64-char hex digest, so a raw token can't slip in.
  edit_token_hash text        NOT NULL CHECK (edit_token_hash ~ '^[0-9a-f]{64}$'),
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS feedback_set_updated_at ON feedback;
CREATE TRIGGER feedback_set_updated_at
  BEFORE UPDATE ON feedback
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- sort=newest|oldest (id breaks ties so paging is stable)
CREATE INDEX IF NOT EXISTS feedback_created_at_idx ON feedback (created_at, id);
-- rating=N filter, and sort=rating-high|rating-low
CREATE INDEX IF NOT EXISTS feedback_rating_created_at_idx ON feedback (rating, created_at);
-- search=: one trigram index over the same expression the list query searches.
-- The query must use this exact expression for the index to apply.
CREATE INDEX IF NOT EXISTS feedback_search_trgm_idx ON feedback
  USING gin ((full_name || ' ' || course_name || ' ' || instructor_name || ' ' || feedback) gin_trgm_ops);

CREATE TABLE IF NOT EXISTS contact_messages (
  id         integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  first_name text        NOT NULL CHECK (char_length(btrim(first_name)) BETWEEN 1 AND 100),
  last_name  text        NOT NULL CHECK (char_length(btrim(last_name)) BETWEEN 1 AND 100),
  email      text        NOT NULL CHECK (char_length(email) <= 254 AND email LIKE '%_@_%'),
  phone      text        CHECK (char_length(phone) <= 30),
  subject    text        NOT NULL CHECK (subject IN ('general', 'support', 'feedback', 'partnership', 'bug', 'feature', 'other')),
  message    text        NOT NULL CHECK (char_length(btrim(message)) BETWEEN 1 AND 5000),
  newsletter boolean     NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
