-- YoungSkylark CMS. Apply to the D1 database bound as DB.
CREATE TABLE IF NOT EXISTS posts (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  excerpt TEXT NOT NULL DEFAULT '',
  body TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT 'article' CHECK(category IN ('article','research','publication')),
  status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','published','archived')),
  bibliography TEXT NOT NULL DEFAULT '',
  doi TEXT NOT NULL DEFAULT '',
  tags TEXT NOT NULL DEFAULT '[]',
  version INTEGER NOT NULL DEFAULT 1 CHECK(version > 0),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  published_at TEXT
);
CREATE INDEX IF NOT EXISTS posts_publication_order ON posts(status, published_at DESC);
CREATE INDEX IF NOT EXISTS posts_category ON posts(category, status);

-- Aggregate page views by Asia/Seoul calendar date. No raw IPs or user agents are stored.
CREATE TABLE IF NOT EXISTS view_counts (
  day_kst TEXT PRIMARY KEY,
  views INTEGER NOT NULL DEFAULT 0 CHECK(views >= 0)
);
CREATE TABLE IF NOT EXISTS view_dedup (
  fingerprint TEXT PRIMARY KEY,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS view_dedup_expiry ON view_dedup(expires_at);
