-- Performance indexes for D1 (free plan bills rows scanned, not rows returned).
-- Each one turns a full-table scan on a hot path into an index range scan.

-- Home "Vừa mở" feed + admin dashboard (ORDER BY / range on created_at)
CREATE INDEX IF NOT EXISTS mystery_pulls_created_at_idx ON mystery_pulls(created_at);
-- Order detail, admin order list item counts, dashboard top products, cascade deletes
CREATE INDEX IF NOT EXISTS order_items_order_id_idx ON order_items(order_id);
-- Variants attached to every product list/detail
CREATE INDEX IF NOT EXISTS product_variants_product_id_idx ON product_variants(product_id);
-- Public product list (status filter + newest first) and low-stock counters
CREATE INDEX IF NOT EXISTS products_status_created_idx ON products(status, created_at);
CREATE INDEX IF NOT EXISTS products_status_stock_idx ON products(status, stock);
-- Dashboard: new users per period
CREATE INDEX IF NOT EXISTS users_created_at_idx ON users(created_at);
-- Dashboard: fees per period (replaces the type-only index)
CREATE INDEX IF NOT EXISTS wallet_tx_type_created_idx ON wallet_transactions(type, created_at);
DROP INDEX IF EXISTS wallet_tx_type_idx;
-- Dashboard: approved top-ups per period
CREATE INDEX IF NOT EXISTS wallet_topups_status_reviewed_idx ON wallet_topups(status, reviewed_at);
-- Admin pack detail: card counts per pack
CREATE INDEX IF NOT EXISTS user_mystery_cards_pack_idx ON user_mystery_cards(pack_id, status);
-- Graded card lists (newest first)
CREATE INDEX IF NOT EXISTS cards_created_at_idx ON cards(created_at);
-- Public blog list
CREATE INDEX IF NOT EXISTS posts_status_published_idx ON posts(status, published_at);
-- Admin order list (ORDER BY created_at DESC, id DESC)
CREATE INDEX IF NOT EXISTS orders_created_id_idx ON orders(created_at, id);
-- Duplicates the UNIQUE index on posts.slug; only costs writes
DROP INDEX IF EXISTS posts_slug_idx;
