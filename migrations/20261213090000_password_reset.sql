-- Forgot-password links. One live link per user; only the SHA-256 of the token is stored,
-- so a database leak never yields a working link. A new request replaces the row.
CREATE TABLE IF NOT EXISTS password_reset_tokens (
  user_id TEXT PRIMARY KEY NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at INTEGER NOT NULL,
  sent_at INTEGER NOT NULL
);
