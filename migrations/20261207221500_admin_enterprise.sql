-- Admin Enterprise: User status/lock, Audit Logs, SePay Settings

ALTER TABLE users ADD COLUMN status TEXT NOT NULL DEFAULT 'ACTIVE';
ALTER TABLE users ADD COLUMN locked_at INTEGER;

CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  actor_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  actor_email TEXT,
  action TEXT NOT NULL,
  resource TEXT NOT NULL,
  resource_id TEXT,
  summary TEXT NOT NULL,
  metadata TEXT,
  ip TEXT,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS audit_logs_actor_idx ON audit_logs(actor_id);
CREATE INDEX IF NOT EXISTS audit_logs_resource_idx ON audit_logs(resource);
CREATE INDEX IF NOT EXISTS audit_logs_created_at_idx ON audit_logs(created_at);

INSERT OR IGNORE INTO settings (key, value, "group", autoload, updated_at) VALUES
  ('payment.sepay_enabled', 'false', 'payment', 1, unixepoch()),
  ('payment.sepay_webhook_secret', '', 'payment', 0, unixepoch()),
  ('payment.sepay_prefix', 'CardVault', 'payment', 1, unixepoch());
