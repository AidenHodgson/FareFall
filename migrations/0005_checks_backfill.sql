-- Copy fares saved in the old one-row-per-fare `prices` table into `checks`, one row per
-- route per hour (a route is checked at most every 3 hours, so an hour holds one check;
-- its fares were saved a few seconds apart in chunks of 8). Run once after 0005_checks.sql,
-- then again with the WHERE line changed to `id > <last copied prices id>` to catch up
-- anything the old checker saved in between. Ordered by time so check ids keep rising.
INSERT INTO checks (origin, destination, cabin, checked_at, low, fares)
SELECT origin, destination, cabin, MIN(checked_at), MIN(price),
       json_group_array(json_array(depart_date, return_date, price, typical, range_low, range_high,
                                   airline, stops, json(airline_prices)))
FROM prices
WHERE id <= :max_id
GROUP BY origin, destination, cabin, strftime('%Y-%m-%d %H', checked_at)
ORDER BY MIN(checked_at), origin, destination, cabin;
