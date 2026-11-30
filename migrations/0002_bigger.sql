-- FareFall: calendars, new alerts, sign-in codes, chat, app
ALTER TABLE users ADD COLUMN school TEXT;                 -- key in data/schools.json, e.g. 'uga'
ALTER TABLE users ADD COLUMN breaks_only INTEGER NOT NULL DEFAULT 0; -- 1 = only alert for trips inside school breaks

-- Trips someone already booked; FareFall re-prices them and says if the fare drops
CREATE TABLE IF NOT EXISTS bookings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  origin TEXT NOT NULL, destination TEXT NOT NULL, cabin TEXT NOT NULL DEFAULT 'ECONOMY',
  depart_date TEXT NOT NULL, return_date TEXT NOT NULL,
  airline TEXT,                    -- code, e.g. 'DL'; NULL = any airline
  price_paid INTEGER NOT NULL,
  min_drop INTEGER NOT NULL DEFAULT 40,   -- only tell them about drops this big
  last_price INTEGER, last_checked TEXT, alerted_price INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_bookings_user ON bookings(user_id);

-- "Anywhere under $X from my airport"
CREATE TABLE IF NOT EXISTS budget_watches (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  origin TEXT NOT NULL, max_price INTEGER NOT NULL,
  region TEXT NOT NULL DEFAULT 'any', months_ahead INTEGER NOT NULL DEFAULT 6,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS budget_alerts (
  budget_id INTEGER NOT NULL, destination TEXT NOT NULL, depart_date TEXT NOT NULL,
  price INTEGER NOT NULL, sent_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_budget_alerts ON budget_alerts(budget_id, sent_at);

-- Every rough Explore price (all destinations, not just watched ones), 14 days
CREATE TABLE IF NOT EXISTS explore (
  origin TEXT NOT NULL, destination TEXT NOT NULL, depart_date TEXT NOT NULL,
  nights INTEGER NOT NULL, price INTEGER NOT NULL,
  checked_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_explore ON explore(origin, checked_at);

-- Friday to Sunday trips, kept apart from the regular route history
CREATE TABLE IF NOT EXISTS weekend_prices (
  origin TEXT NOT NULL, destination TEXT NOT NULL, depart_date TEXT NOT NULL, return_date TEXT NOT NULL,
  price INTEGER NOT NULL, typical INTEGER, airline TEXT, stops INTEGER,
  checked_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_weekend ON weekend_prices(origin, checked_at);

-- Every sale FareFall has seen (for the archive), one row per route and departure month
CREATE TABLE IF NOT EXISTS deal_log (
  origin TEXT NOT NULL, destination TEXT NOT NULL, cabin TEXT NOT NULL, month TEXT NOT NULL,
  best_price INTEGER NOT NULL, typical INTEGER, pct INTEGER, depart_date TEXT, return_date TEXT,
  airline TEXT, mistake INTEGER NOT NULL DEFAULT 0,
  first_seen TEXT NOT NULL DEFAULT (datetime('now')), last_seen TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (origin, destination, cabin, month, first_seen)
);
CREATE INDEX IF NOT EXISTS idx_deal_log_seen ON deal_log(last_seen);

-- 6-digit sign-in codes (only a hash is kept)
CREATE TABLE IF NOT EXISTS login_codes (
  id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, code_hash TEXT NOT NULL,
  tries INTEGER NOT NULL DEFAULT 0, used INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_login_codes ON login_codes(user_id, created_at);

-- Phones that get push alerts (Expo push tokens from the app)
CREATE TABLE IF NOT EXISTS devices (
  token TEXT PRIMARY KEY, user_id INTEGER NOT NULL, platform TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')), last_error TEXT
);

-- Chat usage, for the spending cap
CREATE TABLE IF NOT EXISTS chat_usage (
  id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, input_tokens INTEGER, output_tokens INTEGER,
  cost_micro INTEGER, created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_chat_usage ON chat_usage(created_at);
