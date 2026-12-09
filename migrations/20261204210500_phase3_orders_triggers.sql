-- Phase 3: Orders extensions, Order Items snapshot, Payment Accounts, Order Events, Stock Triggers

ALTER TABLE orders ADD COLUMN payment_status TEXT NOT NULL DEFAULT 'UNPAID';
ALTER TABLE orders ADD COLUMN payment_proof_url TEXT;
ALTER TABLE orders ADD COLUMN payment_verified_at INTEGER;
ALTER TABLE orders ADD COLUMN payment_verified_by TEXT REFERENCES users(id);
ALTER TABLE orders ADD COLUMN tracking_code TEXT;
ALTER TABLE orders ADD COLUMN shipping_province TEXT;
ALTER TABLE orders ADD COLUMN shipping_district TEXT;
ALTER TABLE orders ADD COLUMN shipping_ward TEXT;
ALTER TABLE orders ADD COLUMN cancelled_reason TEXT;
ALTER TABLE orders ADD COLUMN cancelled_at INTEGER;
ALTER TABLE orders ADD COLUMN cancelled_by TEXT REFERENCES users(id);

CREATE INDEX IF NOT EXISTS orders_user_id_idx ON orders(user_id);
CREATE INDEX IF NOT EXISTS orders_status_idx ON orders(status);
CREATE INDEX IF NOT EXISTS orders_payment_status_idx ON orders(payment_status);
CREATE INDEX IF NOT EXISTS orders_created_at_idx ON orders(created_at);

ALTER TABLE order_items ADD COLUMN variant_id TEXT;
ALTER TABLE order_items ADD COLUMN variant_label TEXT;
ALTER TABLE order_items ADD COLUMN snapshot_price INTEGER NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS payment_accounts (
  id TEXT PRIMARY KEY,
  bank_code TEXT NOT NULL,
  bank_name TEXT NOT NULL,
  account_no TEXT NOT NULL,
  account_name TEXT NOT NULL,
  is_default INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'ACTIVE',
  created_at INTEGER NOT NULL,
  updated_at INTEGER,
  deleted_at INTEGER
);

CREATE TABLE IF NOT EXISTS order_events (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL,
  from_status TEXT,
  to_status TEXT,
  note TEXT,
  actor_id TEXT REFERENCES users(id),
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS order_events_order_id_idx ON order_events(order_id);

CREATE TRIGGER IF NOT EXISTS prevent_negative_stock_products
BEFORE UPDATE ON products
WHEN NEW.stock < 0
BEGIN
  SELECT RAISE(ABORT, 'Stock cannot be negative');
END;

CREATE TRIGGER IF NOT EXISTS prevent_negative_stock_variants
BEFORE UPDATE ON product_variants
WHEN NEW.stock < 0
BEGIN
  SELECT RAISE(ABORT, 'Variant stock cannot be negative');
END;
