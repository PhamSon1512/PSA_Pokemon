-- Fix backfill for category_id and product_badge_assignments
UPDATE products
SET category_id = (SELECT id FROM categories WHERE categories.name = products.category)
WHERE category_id IS NULL AND category IS NOT NULL;

INSERT OR IGNORE INTO product_badge_assignments (product_id, badge_id)
SELECT p.id, b.id
FROM products p, json_each(p.badges) j
JOIN badges b ON b.name = j.value
WHERE p.badges IS NOT NULL AND json_valid(p.badges);
