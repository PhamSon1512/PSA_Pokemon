-- Thanh toán VietQR: only ONE receiving account can be active for payments at a time.
-- Keep the current default (else the newest) active, switch the rest off, and let the DB enforce it.
UPDATE payment_accounts
SET status = 'INACTIVE', is_default = 0, updated_at = unixepoch()
WHERE deleted_at IS NULL
  AND status = 'ACTIVE'
  AND id <> (
    SELECT id FROM payment_accounts
    WHERE deleted_at IS NULL AND status = 'ACTIVE'
    ORDER BY is_default DESC, created_at DESC
    LIMIT 1
  );

UPDATE payment_accounts
SET is_default = CASE WHEN status = 'ACTIVE' AND deleted_at IS NULL THEN 1 ELSE 0 END;

CREATE UNIQUE INDEX IF NOT EXISTS payment_accounts_one_active_udx
  ON payment_accounts (status)
  WHERE status = 'ACTIVE' AND deleted_at IS NULL;

-- Ví VCA: "Nội dung chuyển khoản theo cú pháp" (ON = customer must transfer with PREFIX + code).
INSERT OR IGNORE INTO settings (key, value, "group", autoload, updated_at)
VALUES ('wallet.require_transfer_content', 'true', 'wallet', 1, unixepoch());
