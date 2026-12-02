CREATE TABLE IF NOT EXISTS post_stats (
  post_type TEXT NOT NULL,
  slug TEXT NOT NULL,
  views INTEGER NOT NULL DEFAULT 0,
  likes INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (post_type, slug)
);

CREATE TABLE IF NOT EXISTS post_likes (
  post_type TEXT NOT NULL,
  slug TEXT NOT NULL,
  ip_hash TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (post_type, slug, ip_hash)
);

CREATE INDEX IF NOT EXISTS idx_post_likes_ip_created
  ON post_likes (ip_hash, created_at);

CREATE TABLE IF NOT EXISTS post_views (
  post_type TEXT NOT NULL,
  slug TEXT NOT NULL,
  ip_hash TEXT NOT NULL,
  viewed_at TEXT NOT NULL,
  PRIMARY KEY (post_type, slug, ip_hash)
);
