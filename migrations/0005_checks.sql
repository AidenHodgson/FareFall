-- One row per route check (Dec 2026).
--
-- D1's free plan allows 100,000 rows written a day for the whole account, and every row
-- in `prices` cost 5 (the row plus its 4 indexes), so one route check with ~17 dates cost
-- about 85. A check is now one row in `checks` with all its fares in a JSON list: about
-- 5 rows written per check, whatever the number of dates.
--
-- The price_rows views turn checks back into one row per fare with the old `prices`
-- columns, so queries read almost the same as before. Each view is pinned to one index
-- (a view can't take INDEXED BY from outside), so pick the view whose index fits:
--   price_rows_route   origin + destination + cabin + checked_at window
--   price_rows_origin  origin + checked_at window
--   price_rows_dest    destination + checked_at window
--   price_rows_recent  checked_at window only
--   price_rows         let SQLite choose
-- `id` is check id * 1000 + position in the list, so a later check always has a higher id.

CREATE TABLE IF NOT EXISTS checks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  origin TEXT NOT NULL,
  destination TEXT NOT NULL,
  cabin TEXT NOT NULL,
  checked_at TEXT NOT NULL DEFAULT (datetime('now')),
  low INTEGER,                     -- cheapest fare in this check
  fares TEXT NOT NULL              -- JSON: [[depart_date, return_date, price, typical, range_low, range_high, airline, stops, {"DL": 980}], ...]
);
CREATE INDEX IF NOT EXISTS idx_checks_route ON checks(origin, destination, cabin, checked_at);
CREATE INDEX IF NOT EXISTS idx_checks_origin ON checks(origin, checked_at);
CREATE INDEX IF NOT EXISTS idx_checks_dest ON checks(destination, checked_at);
CREATE INDEX IF NOT EXISTS idx_checks_checked ON checks(checked_at);

DROP VIEW IF EXISTS price_rows;
CREATE VIEW price_rows AS
SELECT c.id * 1000 + f.key AS id, c.id AS check_id, c.origin, c.destination, c.cabin, c.checked_at,
       f.value ->> 0 AS depart_date, f.value ->> 1 AS return_date, f.value ->> 2 AS price,
       f.value ->> 3 AS typical, f.value ->> 4 AS range_low, f.value ->> 5 AS range_high,
       f.value ->> 6 AS airline, f.value ->> 7 AS stops, f.value ->> 8 AS airline_prices
FROM checks c, json_each(c.fares) f;

DROP VIEW IF EXISTS price_rows_route;
CREATE VIEW price_rows_route AS
SELECT c.id * 1000 + f.key AS id, c.id AS check_id, c.origin, c.destination, c.cabin, c.checked_at,
       f.value ->> 0 AS depart_date, f.value ->> 1 AS return_date, f.value ->> 2 AS price,
       f.value ->> 3 AS typical, f.value ->> 4 AS range_low, f.value ->> 5 AS range_high,
       f.value ->> 6 AS airline, f.value ->> 7 AS stops, f.value ->> 8 AS airline_prices
FROM checks c INDEXED BY idx_checks_route, json_each(c.fares) f;

DROP VIEW IF EXISTS price_rows_origin;
CREATE VIEW price_rows_origin AS
SELECT c.id * 1000 + f.key AS id, c.id AS check_id, c.origin, c.destination, c.cabin, c.checked_at,
       f.value ->> 0 AS depart_date, f.value ->> 1 AS return_date, f.value ->> 2 AS price,
       f.value ->> 3 AS typical, f.value ->> 4 AS range_low, f.value ->> 5 AS range_high,
       f.value ->> 6 AS airline, f.value ->> 7 AS stops, f.value ->> 8 AS airline_prices
FROM checks c INDEXED BY idx_checks_origin, json_each(c.fares) f;

DROP VIEW IF EXISTS price_rows_dest;
CREATE VIEW price_rows_dest AS
SELECT c.id * 1000 + f.key AS id, c.id AS check_id, c.origin, c.destination, c.cabin, c.checked_at,
       f.value ->> 0 AS depart_date, f.value ->> 1 AS return_date, f.value ->> 2 AS price,
       f.value ->> 3 AS typical, f.value ->> 4 AS range_low, f.value ->> 5 AS range_high,
       f.value ->> 6 AS airline, f.value ->> 7 AS stops, f.value ->> 8 AS airline_prices
FROM checks c INDEXED BY idx_checks_dest, json_each(c.fares) f;

DROP VIEW IF EXISTS price_rows_recent;
CREATE VIEW price_rows_recent AS
SELECT c.id * 1000 + f.key AS id, c.id AS check_id, c.origin, c.destination, c.cabin, c.checked_at,
       f.value ->> 0 AS depart_date, f.value ->> 1 AS return_date, f.value ->> 2 AS price,
       f.value ->> 3 AS typical, f.value ->> 4 AS range_low, f.value ->> 5 AS range_high,
       f.value ->> 6 AS airline, f.value ->> 7 AS stops, f.value ->> 8 AS airline_prices
FROM checks c INDEXED BY idx_checks_checked, json_each(c.fares) f;
