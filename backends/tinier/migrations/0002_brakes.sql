-- How many links, cards or journals an address made on a UTC day, under a keyed hash of the address
-- (backends/tinier/brake.ts). day is days since 1970-01-01. The sweep keeps today's and yesterday's rows.
CREATE TABLE IF NOT EXISTS brakes (
  h TEXT PRIMARY KEY,
  n INTEGER NOT NULL,
  day INTEGER NOT NULL
);
