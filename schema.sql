-- Flightwatch schema for Cloudflare D1 (SQLite)
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  active INTEGER NOT NULL DEFAULT 1,
  token TEXT,                      -- secret for their settings page link
  basecamp INTEGER NOT NULL DEFAULT 0, -- 1 = also ping a Basecamp app (optional)
  airlines TEXT,                   -- e.g. 'DL' or 'DL,AF'; empty = any airline
  airline_mode TEXT NOT NULL DEFAULT 'prefer', -- 'prefer' (fall back if they don't fly it) or 'only'
  digest INTEGER NOT NULL DEFAULT 0, -- 1 = check-in email Sunday and Wednesday mornings
  confirmed INTEGER NOT NULL DEFAULT 1, -- 0 until a self sign-up opens their link
  source TEXT NOT NULL DEFAULT 'admin', -- 'admin' or 'signup'
  nearby TEXT,                      -- nearby airports to also fly from, e.g. 'BNA,CLT'
  nearby_savings INTEGER NOT NULL DEFAULT 150, -- a nearby sale must beat home by this much
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_token ON users(token);

-- One row per route a person wants to watch
CREATE TABLE IF NOT EXISTS watches (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  origin TEXT NOT NULL,            -- IATA code, e.g. ATL
  destination TEXT NOT NULL,       -- IATA code, e.g. FCO
  cabin TEXT NOT NULL DEFAULT 'ECONOMY',
  min_nights INTEGER NOT NULL DEFAULT 5,
  max_nights INTEGER NOT NULL DEFAULT 10,
  months_ahead INTEGER NOT NULL DEFAULT 6,
  max_price INTEGER,               -- always alert under this price (optional)
  drop_pct INTEGER NOT NULL DEFAULT 30, -- alert when this % below normal
  max_stops INTEGER,               -- NULL any, 0 nonstop only, 1 one stop max
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Every price we see, shared across users
CREATE TABLE IF NOT EXISTS prices (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  origin TEXT NOT NULL,
  destination TEXT NOT NULL,
  cabin TEXT NOT NULL,
  depart_date TEXT NOT NULL,
  return_date TEXT NOT NULL,
  price INTEGER NOT NULL,
  typical INTEGER,                 -- Google's typical price for this search
  range_low INTEGER,               -- Google's usual price range
  range_high INTEGER,
  airline TEXT,                    -- airlines on the cheapest itinerary, e.g. 'DL,KE'
  stops INTEGER,
  airline_prices TEXT,             -- JSON: cheapest price per airline, e.g. {"DL": 980, "AA": 812}
  checked_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_prices_route ON prices(origin, destination, cabin, checked_at);

-- Alerts already sent, so nobody gets the same deal twice
CREATE TABLE IF NOT EXISTS alerts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  watch_id INTEGER NOT NULL REFERENCES watches(id) ON DELETE CASCADE,
  depart_date TEXT NOT NULL,
  return_date TEXT NOT NULL,
  price INTEGER NOT NULL,
  sent_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_alerts_watch ON alerts(watch_id, sent_at);
CREATE INDEX IF NOT EXISTS idx_prices_checked ON prices(checked_at);

-- Check-in emails already sent (one per person per day)
CREATE TABLE IF NOT EXISTS digests (
  user_id INTEGER NOT NULL,
  day TEXT NOT NULL,
  sent_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (user_id, day)
);

CREATE TABLE IF NOT EXISTS route_trends (
  origin TEXT NOT NULL, destination TEXT NOT NULL, cabin TEXT NOT NULL,
  depart_date TEXT, return_date TEXT,
  series TEXT NOT NULL,            -- JSON [[YYYY-MM-DD, price], ...]: Google's 60-day history for the best date
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (origin, destination, cabin)
);
-- Emails the website asks the checker to send (welcome, lost link)
CREATE TABLE IF NOT EXISTS outbox (
  id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL, user_id INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')), sent_at TEXT, error TEXT
);
CREATE TABLE IF NOT EXISTS signups (
  id INTEGER PRIMARY KEY AUTOINCREMENT, ip TEXT, email TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY, value TEXT, updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Cheap Explore scan results (rough prices, only for destinations someone watches)
CREATE TABLE IF NOT EXISTS radar (
  origin TEXT NOT NULL, destination TEXT NOT NULL, depart_date TEXT NOT NULL,
  nights INTEGER NOT NULL, price INTEGER NOT NULL,
  checked_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_radar_route ON radar(origin, destination, checked_at);

-- When each route last got a full check, and why
CREATE TABLE IF NOT EXISTS route_state (
  origin TEXT NOT NULL, destination TEXT NOT NULL, cabin TEXT NOT NULL,
  last_full TEXT, last_reason TEXT,
  PRIMARY KEY (origin, destination, cabin)
);
