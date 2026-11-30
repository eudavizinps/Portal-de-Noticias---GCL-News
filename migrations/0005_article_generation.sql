ALTER TABLE articles ADD COLUMN body_requested_at TEXT;
CREATE TABLE IF NOT EXISTS article_generation_quota (
  day TEXT PRIMARY KEY NOT NULL,
  requested INTEGER NOT NULL DEFAULT 0
);
