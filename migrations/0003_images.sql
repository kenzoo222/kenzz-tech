-- Uploaded laptop photos. The id is the SHA-256 of the bytes plus the real
-- extension, so the same photo saved twice reuses one row and can be cached
-- forever. products.photo keeps pointing at them as api/img/<id>.
CREATE TABLE IF NOT EXISTS images (
  id         TEXT PRIMARY KEY,
  mime       TEXT NOT NULL,
  bytes      BLOB NOT NULL,
  size       INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS images_created ON images(created_at);
