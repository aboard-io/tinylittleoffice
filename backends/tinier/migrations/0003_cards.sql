-- One row per preview card (backends/cards/cards.ts): a PNG of a shared document's first page, its title and first words,
-- the app that made it, and when it expires (ms since the epoch). The shortener's hourly sweep deletes expired ones.
CREATE TABLE IF NOT EXISTS cards (
  id TEXT PRIMARY KEY,
  app TEXT NOT NULL,
  title TEXT NOT NULL,
  text TEXT NOT NULL,
  png BLOB NOT NULL,
  exp INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS cards_exp ON cards (exp);
