-- Kenzz Tech catalogue database.
CREATE TABLE IF NOT EXISTS products (
  id TEXT PRIMARY KEY,
  position INTEGER NOT NULL,
  name TEXT NOT NULL,
  cpu TEXT NOT NULL,
  gen INTEGER NOT NULL,
  ram INTEGER NOT NULL,
  ssd INTEGER NOT NULL,
  gpu TEXT NOT NULL,
  qty INTEGER NOT NULL,
  price INTEGER NOT NULL,
  old_price INTEGER,
  icon TEXT NOT NULL DEFAULT 'laptop',
  photo TEXT,
  photos TEXT NOT NULL DEFAULT '[]',
  visible INTEGER NOT NULL DEFAULT 1,
  updated TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS products_order ON products (visible, position);

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS auth_attempts (
  key TEXT PRIMARY KEY,
  count INTEGER NOT NULL,
  first_at INTEGER NOT NULL
);
