-- Cut D1 rows read (the free plan allows 5 million a day for the whole account).
-- Without these, queries that filter prices by airport only ("origin = ? AND checked_at >= ...")
-- or by destination read every row for that airport, or the whole table, and the hourly
-- cleanup deletes on radar, explore and weekend_prices scanned those whole tables.
CREATE INDEX IF NOT EXISTS idx_prices_origin ON prices(origin, checked_at);
CREATE INDEX IF NOT EXISTS idx_prices_dest ON prices(destination, checked_at);
CREATE INDEX IF NOT EXISTS idx_radar_checked ON radar(checked_at);
CREATE INDEX IF NOT EXISTS idx_explore_checked ON explore(checked_at);
CREATE INDEX IF NOT EXISTS idx_weekend_checked ON weekend_prices(checked_at);
-- Lets SQLite's planner pick the right index (Cloudflare recommends this after adding indexes)
PRAGMA optimize;
