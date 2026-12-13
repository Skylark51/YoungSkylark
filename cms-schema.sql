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

CREATE TABLE IF NOT EXISTS post_settings(post_id TEXT PRIMARY KEY REFERENCES posts(id) ON DELETE CASCADE,settings_json TEXT NOT NULL DEFAULT '{}',format TEXT NOT NULL DEFAULT 'markdown' CHECK(format IN ('markdown','html')),password_hash TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS cms_categories(id TEXT PRIMARY KEY,name TEXT NOT NULL,slug TEXT NOT NULL UNIQUE,description TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS cms_templates(id TEXT PRIMARY KEY,name TEXT NOT NULL,body TEXT NOT NULL DEFAULT '',format TEXT NOT NULL DEFAULT 'markdown' CHECK(format IN ('markdown','html')));
CREATE TABLE IF NOT EXISTS cms_settings(id TEXT PRIMARY KEY,value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS cms_media(id TEXT PRIMARY KEY,name TEXT NOT NULL,mime TEXT NOT NULL,size INTEGER NOT NULL CHECK(size BETWEEN 1 AND 1048576),data BLOB NOT NULL,created_at TEXT NOT NULL);

CREATE TABLE IF NOT EXISTS cms_traffic_pages(day_kst TEXT NOT NULL,path TEXT NOT NULL,views INTEGER NOT NULL DEFAULT 0,PRIMARY KEY(day_kst,path));
CREATE TABLE IF NOT EXISTS cms_traffic_channels(day_kst TEXT NOT NULL,channel TEXT NOT NULL CHECK(channel IN ('direct','search','social','referral')),views INTEGER NOT NULL DEFAULT 0,PRIMARY KEY(day_kst,channel));
CREATE TABLE IF NOT EXISTS cms_traffic_visitors(day_kst TEXT NOT NULL,visitor_hash TEXT NOT NULL,PRIMARY KEY(day_kst,visitor_hash));
CREATE TABLE IF NOT EXISTS cms_traffic_daily(day_kst TEXT PRIMARY KEY,visitors INTEGER NOT NULL DEFAULT 0);

-- Platform upgrades (category hierarchy, FTS, R2, revisions and revenue) are in cms-platform-migration.sql; apply that migration once after this base schema.
