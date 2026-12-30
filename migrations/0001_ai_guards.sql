CREATE TABLE IF NOT EXISTS ai_daily_usage (
  day_utc TEXT PRIMARY KEY,
  reserved_neurons REAL NOT NULL DEFAULT 0,
  actual_neurons REAL NOT NULL DEFAULT 0,
  request_count INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS ai_rate_limits (
  bucket_key TEXT PRIMARY KEY,
  request_count INTEGER NOT NULL DEFAULT 0,
  expires_at INTEGER NOT NULL
);
