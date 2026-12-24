-- One row per short link: the ciphertext, its IV, and when it expires (ms since the epoch). Never updated.
-- Every migration here must be safe to run on a database that already has its tables.
-- The deploy applies them (scripts/deploy.mjs).
CREATE TABLE IF NOT EXISTS links (
  id TEXT PRIMARY KEY,
  c TEXT NOT NULL,
  iv TEXT NOT NULL,
  exp INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS links_exp ON links (exp);
