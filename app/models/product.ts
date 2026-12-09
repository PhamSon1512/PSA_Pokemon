import { createId } from '@paralleldrive/cuid2';
import { index, integer, sqliteTable as table, text } from 'drizzle-orm/sqlite-core';
import { categories } from './category';
import { users } from './user';

export const products = table(
  'products',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => createId()),
    name: text('name').notNull(),
    slug: text('slug').notNull().unique(),
    description: text('description'),
    price: integer('price').notNull(), // VND, stored as integer
    comparePrice: integer('compare_price'),
    image: text('image'),
    images: text('images', { mode: 'json' }).$type<string[]>(),
    /** @deprecated Use categoryId instead */
    category: text('category'),
    categoryId: text('category_id').references(() => categories.id, { onDelete: 'set null' }),
    badges: text('badges', { mode: 'json' }).$type<string[]>(),
    sold: integer('sold').notNull().default(0),
    type: text('type', { enum: ['MYSTERY_BAG', 'NORMAL'] })
      .notNull()
      .default('NORMAL'),
    stock: integer('stock').notNull().default(0),
    status: text('status', { enum: ['DRAFT', 'ACTIVE', 'SOLD_OUT'] })
      .notNull()
      .default('DRAFT'),
    hasVariants: integer('has_variants', { mode: 'boolean' }).notNull().default(false),

    // SEO fields
    seoTitle: text('seo_title'),
    seoDescription: text('seo_description'),
    seoKeywords: text('seo_keywords'),

    createdBy: text('created_by').references(() => users.id),
    createdAt: integer('created_at', { mode: 'timestamp' })
      .notNull()
      .$default(() => new Date()),
    updatedAt: integer('updated_at', { mode: 'timestamp' }),
    deletedAt: integer('deleted_at', { mode: 'timestamp' }),
  },
  (t) => [index('products_category_id_idx').on(t.categoryId)],
);
