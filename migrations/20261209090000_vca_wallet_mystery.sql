-- VCA TCG: Internal Wallet + QR top-up + Mystery Packs + Delivery of won cards
-- Money columns are INTEGER VND. Timestamps are INTEGER unix seconds (Drizzle mode: 'timestamp').
-- All balance / stock mutations are expected to run inside a single db.batch();
-- the triggers below ABORT the whole batch if any invariant is violated.

-- ─── 1. Wallet balance on users ─────────────────────────────────────────────
ALTER TABLE users ADD COLUMN wallet_balance INTEGER NOT NULL DEFAULT 0;

CREATE TRIGGER IF NOT EXISTS prevent_negative_wallet_balance
BEFORE UPDATE OF wallet_balance ON users
WHEN NEW.wallet_balance < 0
BEGIN
  SELECT RAISE(ABORT, 'INSUFFICIENT_WALLET_BALANCE');
END;

-- ─── 2. Payment accounts: custom QR image uploaded by admin ─────────────────
-- qr_image_url NULL  → render VietQR from bank_code/account_no
-- qr_image_url SET   → show the admin-uploaded QR image instead
ALTER TABLE payment_accounts ADD COLUMN qr_image_url TEXT;
ALTER TABLE payment_accounts ADD COLUMN note TEXT;

-- ─── 3. Wallet top-up requests ──────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS wallet_topups (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL,                       -- e.g. NAP7K2QX9P (unique, short, uppercase)
  transfer_content TEXT NOT NULL,           -- e.g. "VCA NAP7K2QX9P" — fixed per request
  user_id TEXT NOT NULL REFERENCES users(id),
  payment_account_id TEXT REFERENCES payment_accounts(id) ON DELETE SET NULL,
  amount INTEGER NOT NULL CHECK (amount > 0),
  status TEXT NOT NULL DEFAULT 'PENDING',   -- PENDING | AWAITING_VERIFY | APPROVED | REJECTED | CANCELLED
  source TEXT NOT NULL DEFAULT 'MANUAL',    -- MANUAL (admin approve) | SEPAY (webhook)
  proof_url TEXT,
  customer_note TEXT,
  customer_confirmed_at INTEGER,
  reviewed_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at INTEGER,
  reject_reason TEXT,
  sepay_transaction_id TEXT,
  received_amount INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER
);

CREATE UNIQUE INDEX IF NOT EXISTS wallet_topups_code_udx ON wallet_topups(code);
CREATE UNIQUE INDEX IF NOT EXISTS wallet_topups_transfer_content_udx ON wallet_topups(transfer_content);
CREATE UNIQUE INDEX IF NOT EXISTS wallet_topups_sepay_tx_udx ON wallet_topups(sepay_transaction_id)
  WHERE sepay_transaction_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS wallet_topups_user_idx ON wallet_topups(user_id);
CREATE INDEX IF NOT EXISTS wallet_topups_status_idx ON wallet_topups(status, created_at);

-- A top-up can be approved only once (protects against double-crediting).
CREATE TRIGGER IF NOT EXISTS wallet_topups_no_reapprove
BEFORE UPDATE OF status ON wallet_topups
WHEN OLD.status IN ('APPROVED', 'REJECTED', 'CANCELLED') AND NEW.status <> OLD.status
BEGIN
  SELECT RAISE(ABORT, 'TOPUP_ALREADY_FINALIZED');
END;

-- ─── 4. Wallet ledger ───────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS wallet_transactions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  type TEXT NOT NULL,                       -- TOPUP | PACK_OPEN | SHOP_ORDER | GRADING_FEE | DELIVERY_FEE | REFUND | ADJUSTMENT
  amount INTEGER NOT NULL,                  -- signed: +credit / -debit
  balance_after INTEGER,
  status TEXT NOT NULL DEFAULT 'APPROVED',  -- PENDING | APPROVED | REJECTED
  ref_type TEXT,                            -- wallet_topup | mystery_pull_batch | order | grading_submission | delivery_request
  ref_id TEXT,
  description TEXT,
  actor_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS wallet_tx_user_idx ON wallet_transactions(user_id, created_at);
CREATE INDEX IF NOT EXISTS wallet_tx_type_idx ON wallet_transactions(type);
-- Idempotency: one ledger entry per (type, ref) — e.g. a top-up is credited at most once.
CREATE UNIQUE INDEX IF NOT EXISTS wallet_tx_ref_udx ON wallet_transactions(type, ref_type, ref_id)
  WHERE ref_id IS NOT NULL;

-- ─── 5. Mystery packs ───────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS mystery_packs (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT,
  label TEXT,                               -- campaign label, e.g. "MÙA GIÁNG SINH 2026"
  cover_image_url TEXT,
  price INTEGER NOT NULL CHECK (price > 0),
  total_stock INTEGER NOT NULL CHECK (total_stock >= 0),
  remaining_stock INTEGER NOT NULL CHECK (remaining_stock >= 0),
  opened_count INTEGER NOT NULL DEFAULT 0,
  max_per_open INTEGER NOT NULL DEFAULT 10 CHECK (max_per_open >= 1),
  status TEXT NOT NULL DEFAULT 'DRAFT',     -- DRAFT | ACTIVE | INACTIVE
  is_featured INTEGER NOT NULL DEFAULT 0,   -- the pack shown on the homepage
  sort_order INTEGER NOT NULL DEFAULT 0,
  starts_at INTEGER,
  ends_at INTEGER,
  created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER,
  deleted_at INTEGER
);

CREATE UNIQUE INDEX IF NOT EXISTS mystery_packs_slug_active_udx ON mystery_packs(slug)
  WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS mystery_packs_status_idx ON mystery_packs(status, sort_order);

CREATE TRIGGER IF NOT EXISTS mystery_packs_stock_guard
BEFORE UPDATE OF remaining_stock ON mystery_packs
WHEN NEW.remaining_stock < 0 OR NEW.remaining_stock > NEW.total_stock
BEGIN
  SELECT RAISE(ABORT, 'PACK_OUT_OF_STOCK');
END;

-- ─── 6. Cards inside a pack ─────────────────────────────────────────────────
-- weight is the ONLY source of odds: public rate = weight / SUM(weight of drawable cards).
-- The server computes the displayed percentage from the same weights it draws with.
CREATE TABLE IF NOT EXISTS mystery_pack_cards (
  id TEXT PRIMARY KEY,
  pack_id TEXT NOT NULL REFERENCES mystery_packs(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  rarity TEXT NOT NULL DEFAULT 'COMMON',    -- COMMON | UNCOMMON | RARE | EPIC | LEGENDARY | SECRET
  image_url TEXT,
  description TEXT,
  estimated_value INTEGER,
  weight INTEGER NOT NULL CHECK (weight >= 0),
  quantity INTEGER,                         -- physical copies; NULL = unlimited
  remaining_quantity INTEGER,               -- NULL = unlimited; 0 = no longer drawable
  status TEXT NOT NULL DEFAULT 'ACTIVE',    -- ACTIVE | INACTIVE
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER,
  deleted_at INTEGER
);

CREATE INDEX IF NOT EXISTS mystery_pack_cards_pack_idx ON mystery_pack_cards(pack_id, status);

CREATE TRIGGER IF NOT EXISTS mystery_pack_cards_qty_guard
BEFORE UPDATE OF remaining_quantity ON mystery_pack_cards
WHEN NEW.remaining_quantity IS NOT NULL AND NEW.remaining_quantity < 0
BEGIN
  SELECT RAISE(ABORT, 'CARD_OUT_OF_STOCK');
END;

-- ─── 7. Pulls (open history) ────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS mystery_pulls (
  id TEXT PRIMARY KEY,
  batch_id TEXT NOT NULL,                   -- groups the N pulls of one "open x N" action
  user_id TEXT NOT NULL REFERENCES users(id),
  pack_id TEXT NOT NULL REFERENCES mystery_packs(id),
  pack_card_id TEXT NOT NULL REFERENCES mystery_pack_cards(id),
  price_paid INTEGER NOT NULL,
  card_name TEXT NOT NULL,                  -- snapshot
  card_rarity TEXT NOT NULL,                -- snapshot
  card_image_url TEXT,                      -- snapshot
  rate_bps INTEGER NOT NULL,                -- odds at draw time, basis points (1 = 0.01%)
  wallet_transaction_id TEXT REFERENCES wallet_transactions(id),
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS mystery_pulls_user_idx ON mystery_pulls(user_id, created_at);
CREATE INDEX IF NOT EXISTS mystery_pulls_pack_idx ON mystery_pulls(pack_id, created_at);
CREATE INDEX IF NOT EXISTS mystery_pulls_batch_idx ON mystery_pulls(batch_id);

-- A pull may only be recorded against an ACTIVE, non-deleted pack and an ACTIVE card of that pack.
CREATE TRIGGER IF NOT EXISTS mystery_pulls_pack_guard
BEFORE INSERT ON mystery_pulls
WHEN NOT EXISTS (
  SELECT 1 FROM mystery_packs p
  WHERE p.id = NEW.pack_id AND p.status = 'ACTIVE' AND p.deleted_at IS NULL
)
OR NOT EXISTS (
  SELECT 1 FROM mystery_pack_cards c
  WHERE c.id = NEW.pack_card_id AND c.pack_id = NEW.pack_id
    AND c.status = 'ACTIVE' AND c.deleted_at IS NULL
)
BEGIN
  SELECT RAISE(ABORT, 'PACK_NOT_OPENABLE');
END;

-- ─── 8. Cards owned by users (collection) ───────────────────────────────────
CREATE TABLE IF NOT EXISTS user_mystery_cards (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  pull_id TEXT NOT NULL REFERENCES mystery_pulls(id),
  pack_id TEXT NOT NULL REFERENCES mystery_packs(id),
  pack_card_id TEXT NOT NULL REFERENCES mystery_pack_cards(id),
  card_name TEXT NOT NULL,
  card_rarity TEXT NOT NULL,
  card_image_url TEXT,
  status TEXT NOT NULL DEFAULT 'OWNED',     -- OWNED | IN_DELIVERY | DELIVERED
  delivery_request_id TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER
);

CREATE UNIQUE INDEX IF NOT EXISTS user_mystery_cards_pull_udx ON user_mystery_cards(pull_id);
CREATE INDEX IF NOT EXISTS user_mystery_cards_user_idx ON user_mystery_cards(user_id, status);

-- ─── 9. Delivery requests (ship won cards home) ─────────────────────────────
CREATE TABLE IF NOT EXISTS delivery_requests (
  id TEXT PRIMARY KEY,
  request_no TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id),
  recipient_name TEXT NOT NULL,
  recipient_phone TEXT NOT NULL,
  address TEXT NOT NULL,
  province TEXT,
  district TEXT,
  ward TEXT,
  customer_note TEXT,
  shipping_fee INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'PENDING',   -- PENDING | CONFIRMED | PACKING | SHIPPED | DELIVERED | CANCELLED
  carrier TEXT,
  tracking_code TEXT,
  admin_note TEXT,
  cancelled_reason TEXT,
  handled_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  shipped_at INTEGER,
  delivered_at INTEGER,
  cancelled_at INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER
);

CREATE UNIQUE INDEX IF NOT EXISTS delivery_requests_no_udx ON delivery_requests(request_no);
CREATE INDEX IF NOT EXISTS delivery_requests_user_idx ON delivery_requests(user_id, created_at);
CREATE INDEX IF NOT EXISTS delivery_requests_status_idx ON delivery_requests(status, created_at);

CREATE TABLE IF NOT EXISTS delivery_request_items (
  id TEXT PRIMARY KEY,
  request_id TEXT NOT NULL REFERENCES delivery_requests(id) ON DELETE CASCADE,
  user_card_id TEXT NOT NULL REFERENCES user_mystery_cards(id),
  card_name TEXT NOT NULL,
  card_rarity TEXT NOT NULL,
  card_image_url TEXT,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS delivery_request_items_request_idx ON delivery_request_items(request_id);
CREATE INDEX IF NOT EXISTS delivery_request_items_card_idx ON delivery_request_items(user_card_id);

-- A card can be added to a delivery only if it belongs to the requester and is still OWNED.
CREATE TRIGGER IF NOT EXISTS delivery_items_card_guard
BEFORE INSERT ON delivery_request_items
WHEN NOT EXISTS (
  SELECT 1 FROM user_mystery_cards c
  JOIN delivery_requests r ON r.id = NEW.request_id
  WHERE c.id = NEW.user_card_id AND c.user_id = r.user_id AND c.status = 'OWNED'
)
BEGIN
  SELECT RAISE(ABORT, 'CARD_NOT_DELIVERABLE');
END;

-- ─── 10. Settings ───────────────────────────────────────────────────────────
INSERT OR IGNORE INTO settings (key, value, "group", autoload, updated_at) VALUES
  ('wallet.topup_prefix', 'VCA', 'wallet', 1, unixepoch()),
  ('wallet.topup_min', '10000', 'wallet', 1, unixepoch()),
  ('wallet.topup_max', '50000000', 'wallet', 1, unixepoch()),
  ('mystery.delivery_fee', '30000', 'mystery', 1, unixepoch()),
  ('mystery.delivery_min_cards', '1', 'mystery', 1, unixepoch());

-- Rebrand the SePay transfer prefix only if it was never customised.
UPDATE settings SET value = 'VCA', updated_at = unixepoch()
WHERE key = 'payment.sepay_prefix' AND value = 'CardVault';
