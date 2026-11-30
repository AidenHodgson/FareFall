-- Trip finder and onboarding
ALTER TABLE users ADD COLUMN vibes TEXT;   -- comma list from data/places.json, picked in onboarding

-- Monthly climate per destination (Open-Meteo, last 3 years), filled by the Worker
CREATE TABLE IF NOT EXISTS climate (
  destination TEXT NOT NULL, month INTEGER NOT NULL, high REAL NOT NULL, rain REAL NOT NULL,
  PRIMARY KEY (destination, month)
);

-- A trip finder search someone asked to have priced
CREATE TABLE IF NOT EXISTS finder_searches (
  id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, email TEXT, name TEXT,
  params TEXT NOT NULL,            -- JSON: from, vibes, start, end, nights, budget, label
  created_at TEXT NOT NULL DEFAULT (datetime('now')), notified_at TEXT
);
CREATE TABLE IF NOT EXISTS finder_jobs (
  id INTEGER PRIMARY KEY AUTOINCREMENT, search_id INTEGER NOT NULL,
  origin TEXT NOT NULL, destination TEXT NOT NULL, depart_date TEXT NOT NULL, nights INTEGER NOT NULL,
  price INTEGER, typical INTEGER, airline TEXT, done INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_finder_jobs ON finder_jobs(done, search_id);
