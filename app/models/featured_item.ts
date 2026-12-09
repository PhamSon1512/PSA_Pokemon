import { createId } from '@paralleldrive/cuid2';
import { index, integer, sqliteTable as table, text, uniqueIndex } from 'drizzle-orm/sqlite-core';
import { users } from './user';

export const featuredItems = table(
  'featured_items',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => createId()),
    type: text('type', { enum: ['product', 'card'] }).notNull(),
    refId: text('ref_id').notNull(),
    sortOrder: integer('sort_order').notNull().default(0),
    section: text('section').notNull().default('homepage'),
    createdBy: text('created_by').references(() => users.id),
    createdAt: integer('created_at', { mode: 'timestamp' })
      .notNull()
      .$default(() => new Date()),
  },
  (t) => [
    uniqueIndex('featured_items_ref_udx').on(t.type, t.refId, t.section),
    index('featured_items_section_sort_idx').on(t.section, t.sortOrder),
  ],
);

export type FeaturedItem = typeof featuredItems.$inferSelect;
export type NewFeaturedItem = typeof featuredItems.$inferInsert;
