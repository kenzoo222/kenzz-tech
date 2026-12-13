-- Kenzz Tech orders: one row per order placed from the shop page.
-- The items column holds the snapshot taken at order time: [{id, name, specs, price, qty}].
CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL DEFAULT '',
  name TEXT NOT NULL,
  phone TEXT NOT NULL,
  address TEXT NOT NULL,
  email TEXT NOT NULL,
  payment TEXT NOT NULL,
  items TEXT NOT NULL,
  items_summary TEXT NOT NULL,
  total INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'new',
  ip TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS orders_created ON orders (created_at DESC);
CREATE INDEX IF NOT EXISTS orders_status ON orders (status, created_at DESC);
CREATE INDEX IF NOT EXISTS orders_phone ON orders (phone);
