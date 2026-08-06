PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS transfers (
  code TEXT PRIMARY KEY,
  manage_token_hash TEXT NOT NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS messages (
  id TEXT PRIMARY KEY,
  transfer_code TEXT NOT NULL REFERENCES transfers(code) ON DELETE CASCADE,
  body TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS files (
  id TEXT PRIMARY KEY,
  transfer_code TEXT NOT NULL REFERENCES transfers(code) ON DELETE CASCADE,
  object_key TEXT NOT NULL UNIQUE,
  original_name TEXT NOT NULL,
  content_type TEXT NOT NULL,
  size INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_transfers_expires_at ON transfers(expires_at);
CREATE INDEX IF NOT EXISTS idx_messages_transfer_code ON messages(transfer_code);
CREATE INDEX IF NOT EXISTS idx_files_transfer_code ON files(transfer_code);
