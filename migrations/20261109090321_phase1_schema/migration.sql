-- Migration: add categoryId to products, create product_badge_assignments, testimonials, featured_items, notifications, seed CMS settings

ALTER TABLE `products` ADD COLUMN `category_id` text REFERENCES categories(id) ON DELETE SET NULL;
--> statement-breakpoint

UPDATE `products` 
SET `category_id` = (
  SELECT id FROM categories 
  WHERE name = products.category 
  AND deleted_at IS NULL 
  LIMIT 1
);
--> statement-breakpoint

CREATE INDEX IF NOT EXISTS `products_category_id_idx` ON `products` (`category_id`);
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS `product_badge_assignments` (
  `product_id` text NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  `badge_id` text NOT NULL REFERENCES badges(id) ON DELETE CASCADE,
  `sort_order` integer NOT NULL DEFAULT 0,
  `assigned_at` integer NOT NULL,
  PRIMARY KEY (`product_id`, `badge_id`)
);
--> statement-breakpoint

CREATE INDEX IF NOT EXISTS `pba_badge_id_idx` ON `product_badge_assignments` (`badge_id`);
--> statement-breakpoint

INSERT OR IGNORE INTO `product_badge_assignments` (`product_id`, `badge_id`, `sort_order`, `assigned_at`)
SELECT
  p.id AS product_id,
  b.id AS badge_id,
  je.key AS sort_order,
  strftime('%s', 'now') * 1000 AS assigned_at
FROM `products` p,
     json_each(p.badges) AS je
JOIN `badges` b ON b.name = je.value
WHERE p.badges IS NOT NULL
  AND p.deleted_at IS NULL
  AND b.deleted_at IS NULL;
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS `testimonials` (
  `id` text PRIMARY KEY,
  `name` text NOT NULL,
  `avatar_url` text,
  `role` text,
  `content` text NOT NULL,
  `rating` integer NOT NULL DEFAULT 5 CHECK(rating BETWEEN 1 AND 5),
  `sort_order` integer NOT NULL DEFAULT 0,
  `is_visible` integer NOT NULL DEFAULT 1,
  `created_by` text REFERENCES users(id),
  `created_at` integer NOT NULL,
  `updated_at` integer
);
--> statement-breakpoint

CREATE INDEX IF NOT EXISTS `testimonials_sort_idx` ON `testimonials` (`sort_order`, `is_visible`);
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS `featured_items` (
  `id` text PRIMARY KEY,
  `type` text NOT NULL CHECK(type IN ('product', 'card')),
  `ref_id` text NOT NULL,
  `sort_order` integer NOT NULL DEFAULT 0,
  `section` text NOT NULL DEFAULT 'homepage',
  `created_by` text REFERENCES users(id),
  `created_at` integer NOT NULL
);
--> statement-breakpoint

CREATE UNIQUE INDEX IF NOT EXISTS `featured_items_ref_udx` ON `featured_items` (`type`, `ref_id`, `section`);
--> statement-breakpoint

CREATE INDEX IF NOT EXISTS `featured_items_section_sort_idx` ON `featured_items` (`section`, `sort_order`);
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS `notifications` (
  `id` text PRIMARY KEY,
  `user_id` text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  `type` text NOT NULL,
  `ref_type` text,
  `ref_id` text,
  `title` text NOT NULL,
  `body` text NOT NULL,
  `read_at` integer,
  `created_at` integer NOT NULL
);
--> statement-breakpoint

CREATE INDEX IF NOT EXISTS `notif_user_id_idx` ON `notifications` (`user_id`);
--> statement-breakpoint

CREATE INDEX IF NOT EXISTS `notif_read_at_idx` ON `notifications` (`user_id`, `read_at`);
--> statement-breakpoint

INSERT OR IGNORE INTO `settings` (`key`, `value`, `group`, `autoload`) VALUES
  ('site.name', 'CardVault', 'site', 1),
  ('site.tagline', 'Xác thực & giao dịch giá trị sưu tầm', 'site', 1),
  ('site.description', 'Nền tảng xác thực, thẩm định và giao dịch thẻ sưu tầm tại Việt Nam.', 'site', 1),
  ('site.logoUrl', '', 'site', 1),
  ('site.heroTitle', 'CardVault — Xác thực giá trị. Nâng tầm bộ sưu tập.', 'site', 1),
  ('site.heroSubtitle', 'Thẩm định minh bạch, giao dịch an toàn và bảo chứng uy tín cho mọi bộ sưu tập thẻ.', 'site', 1),
  ('site.domain', 'https://cardvault.vn', 'site', 1),
  ('footer.phone', '', 'footer', 1),
  ('footer.email', 'support@cardvault.vn', 'footer', 1),
  ('footer.address', 'Hà Nội, Việt Nam', 'footer', 1),
  ('footer.facebook', '', 'footer', 1),
  ('footer.zalo', '', 'footer', 1),
  ('footer.youtube', '', 'footer', 1),
  ('chat.zalo.enabled', 'false', 'chat', 1),
  ('chat.zalo.url', '', 'chat', 1),
  ('chat.messenger.enabled', 'false', 'chat', 1),
  ('chat.messenger.url', '', 'chat', 1),
  ('grading.sla_days', '7', 'grading', 1);
