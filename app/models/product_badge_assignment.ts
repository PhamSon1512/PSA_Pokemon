import { index, integer, primaryKey, sqliteTable as table, text } from 'drizzle-orm/sqlite-core';
import { badges } from './badge';
import { products } from './product';

export const productBadgeAssignments = table(
  'product_badge_assignments',
  {
    productId: text('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    badgeId: text('badge_id')
      .notNull()
      .references(() => badges.id, { onDelete: 'cascade' }),
    sortOrder: integer('sort_order').notNull().default(0),
    assignedAt: integer('assigned_at', { mode: 'timestamp' })
      .notNull()
      .$default(() => new Date()),
  },
  (t) => [primaryKey({ columns: [t.productId, t.badgeId] }), index('pba_badge_id_idx').on(t.badgeId)],
);
