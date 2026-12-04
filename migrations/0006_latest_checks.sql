-- Latest check per route and trip length (Dec 4, 2026).
--
-- Pages that show today's prices used to read every check from an airport in the last 2 or 3
-- days (about 27,000 fare rows from ATL per query), which used up D1's free 5 million rows
-- read a day by 8am ET on Dec 4. Only the newest full check of each route and trip length
-- matters for those pages, so the checker now flags it (`latest = 1`, see flightwatch/checks.py)
-- and they read price_rows_latest instead: about a tenth of the rows.
--
-- Run once, after the daily limit resets. Cost: one row written per check updated.

ALTER TABLE checks ADD COLUMN nights INTEGER;
ALTER TABLE checks ADD COLUMN latest INTEGER NOT NULL DEFAULT 0;

UPDATE checks SET nights = CAST(julianday(fares ->> '$[0][1]') - julianday(fares ->> '$[0][0]') AS INTEGER);

UPDATE checks SET latest = 1 WHERE id IN (
  SELECT MAX(id) FROM checks
  WHERE json_array_length(fares) > 1 AND checked_at >= datetime('now', '-3 days')
  GROUP BY origin, destination, cabin, nights);

CREATE INDEX IF NOT EXISTS idx_checks_latest ON checks(origin, checked_at) WHERE latest = 1;

DROP VIEW IF EXISTS price_rows_latest;
CREATE VIEW price_rows_latest AS
SELECT c.id * 1000 + f.key AS id, c.id AS check_id, c.origin, c.destination, c.cabin, c.checked_at,
       f.value ->> 0 AS depart_date, f.value ->> 1 AS return_date, f.value ->> 2 AS price,
       f.value ->> 3 AS typical, f.value ->> 4 AS range_low, f.value ->> 5 AS range_high,
       f.value ->> 6 AS airline, f.value ->> 7 AS stops, f.value ->> 8 AS airline_prices
FROM checks c INDEXED BY idx_checks_latest, json_each(c.fares) f
WHERE c.latest = 1;
