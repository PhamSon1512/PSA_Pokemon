import { createId } from '@paralleldrive/cuid2';
import { sql } from 'drizzle-orm';
import { index, integer, sqliteTable as table, text, uniqueIndex } from 'drizzle-orm/sqlite-core';
import { users } from './user';
import { walletTransactions } from './wallet';

// Schema source of truth: migrations/20261209090000_vca_wallet_mystery.sql
//
// Odds: `mysteryPackCards.weight` is the single source of truth. The public rate shown
// on the site is computed from these same weights (weight / sum of drawable weights),
// so what customers see always matches what the server draws with.

export const MYSTERY_PACK_STATUSES = ['DRAFT', 'ACTIVE', 'INACTIVE'] as const;
export const MYSTERY_RARITIES = ['COMMON', 'UNCOMMON', 'RARE', 'EPIC', 'LEGENDARY', 'SECRET'] as const;
export const USER_MYSTERY_CARD_STATUSES = ['OWNED', 'IN_DELIVERY', 'DELIVERED'] as const;
export const DELIVERY_REQUEST_STATUSES = ['PENDING', 'CONFIRMED', 'PACKING', 'SHIPPED', 'DELIVERED', 'CANCELLED'] as const;

export type MysteryRarity = (typeof MYSTERY_RARITIES)[number];

export const mysteryPacks = table(
  'mystery_packs',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => createId()),
    slug: text('slug').notNull(),
    name: text('name').notNull(),
    description: text('description'),
    label: text('label'),
    coverImageUrl: text('cover_image_url'),
    /** 1-pull price. Always equals the `pulls: 1` tier of `priceTiers` (kept for backward compatibility). */
    price: integer('price').notNull(),
    /**
     * Price tiers [{ pulls, price }] sorted by pulls, always containing pulls = 1.
     * NULL on legacy packs → derived at runtime (see normalizeTiers in ~/lib/mystery).
     * Migration: migrations/20261210120000_mystery_price_tiers.sql
     */
    priceTiers: text('price_tiers', { mode: 'json' }).$type<{ pulls: number; price: number }[] | null>(),
    totalStock: integer('total_stock').notNull(),
    remainingStock: integer('remaining_stock').notNull(),
    openedCount: integer('opened_count').notNull().default(0),
    /** Derived: the largest tier's pull count (kept in sync by the service). */
    maxPerOpen: integer('max_per_open').notNull().default(10),
    /** Only ONE pack may be ACTIVE at a time: activating one pauses the others in the same batch (service). */
    status: text('status', { enum: MYSTERY_PACK_STATUSES }).notNull().default('DRAFT'),
    isFeatured: integer('is_featured', { mode: 'boolean' }).notNull().default(false),
    sortOrder: integer('sort_order').notNull().default(0),
    startsAt: integer('starts_at', { mode: 'timestamp' }),
    endsAt: integer('ends_at', { mode: 'timestamp' }),
    createdBy: text('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: integer('created_at', { mode: 'timestamp' })
      .notNull()
      .$default(() => new Date()),
    updatedAt: integer('updated_at', { mode: 'timestamp' }),
    deletedAt: integer('deleted_at', { mode: 'timestamp' }),
  },
  (t) => [
    uniqueIndex('mystery_packs_slug_active_udx')
      .on(t.slug)
      .where(sql`${t.deletedAt} IS NULL`),
    index('mystery_packs_status_idx').on(t.status, t.sortOrder),
  ],
);

export const mysteryPackCards = table(
  'mystery_pack_cards',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => createId()),
    packId: text('pack_id')
      .notNull()
      .references(() => mysteryPacks.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    rarity: text('rarity', { enum: MYSTERY_RARITIES }).notNull().default('COMMON'),
    imageUrl: text('image_url'),
    description: text('description'),
    estimatedValue: integer('estimated_value'),
    weight: integer('weight').notNull(),
    quantity: integer('quantity'),
    remainingQuantity: integer('remaining_quantity'),
    status: text('status', { enum: ['ACTIVE', 'INACTIVE'] })
      .notNull()
      .default('ACTIVE'),
    sortOrder: integer('sort_order').notNull().default(0),
    createdAt: integer('created_at', { mode: 'timestamp' })
      .notNull()
      .$default(() => new Date()),
    updatedAt: integer('updated_at', { mode: 'timestamp' }),
    deletedAt: integer('deleted_at', { mode: 'timestamp' }),
  },
  (t) => [index('mystery_pack_cards_pack_idx').on(t.packId, t.status)],
);

export const mysteryPulls = table(
  'mystery_pulls',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => createId()),
    batchId: text('batch_id').notNull(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id),
    packId: text('pack_id')
      .notNull()
      .references(() => mysteryPacks.id),
    packCardId: text('pack_card_id')
      .notNull()
      .references(() => mysteryPackCards.id),
    pricePaid: integer('price_paid').notNull(),
    cardName: text('card_name').notNull(),
    cardRarity: text('card_rarity', { enum: MYSTERY_RARITIES }).notNull(),
    cardImageUrl: text('card_image_url'),
    /** Odds at draw time in basis points (10000 = 100%). */
    rateBps: integer('rate_bps').notNull(),
    walletTransactionId: text('wallet_transaction_id').references(() => walletTransactions.id),
    createdAt: integer('created_at', { mode: 'timestamp' })
      .notNull()
      .$default(() => new Date()),
  },
  (t) => [
    index('mystery_pulls_user_idx').on(t.userId, t.createdAt),
    index('mystery_pulls_pack_idx').on(t.packId, t.createdAt),
    index('mystery_pulls_batch_idx').on(t.batchId),
  ],
);

export const userMysteryCards = table(
  'user_mystery_cards',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => createId()),
    userId: text('user_id')
      .notNull()
      .references(() => users.id),
    pullId: text('pull_id')
      .notNull()
      .references(() => mysteryPulls.id),
    packId: text('pack_id')
      .notNull()
      .references(() => mysteryPacks.id),
    packCardId: text('pack_card_id')
      .notNull()
      .references(() => mysteryPackCards.id),
    cardName: text('card_name').notNull(),
    cardRarity: text('card_rarity', { enum: MYSTERY_RARITIES }).notNull(),
    cardImageUrl: text('card_image_url'),
    status: text('status', { enum: USER_MYSTERY_CARD_STATUSES }).notNull().default('OWNED'),
    deliveryRequestId: text('delivery_request_id'),
    createdAt: integer('created_at', { mode: 'timestamp' })
      .notNull()
      .$default(() => new Date()),
    updatedAt: integer('updated_at', { mode: 'timestamp' }),
  },
  (t) => [uniqueIndex('user_mystery_cards_pull_udx').on(t.pullId), index('user_mystery_cards_user_idx').on(t.userId, t.status)],
);

export const deliveryRequests = table(
  'delivery_requests',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => createId()),
    requestNo: text('request_no').notNull(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id),
    recipientName: text('recipient_name').notNull(),
    recipientPhone: text('recipient_phone').notNull(),
    address: text('address').notNull(),
    province: text('province'),
    district: text('district'),
    ward: text('ward'),
    customerNote: text('customer_note'),
    shippingFee: integer('shipping_fee').notNull().default(0),
    status: text('status', { enum: DELIVERY_REQUEST_STATUSES }).notNull().default('PENDING'),
    carrier: text('carrier'),
    trackingCode: text('tracking_code'),
    adminNote: text('admin_note'),
    cancelledReason: text('cancelled_reason'),
    handledBy: text('handled_by').references(() => users.id, { onDelete: 'set null' }),
    shippedAt: integer('shipped_at', { mode: 'timestamp' }),
    deliveredAt: integer('delivered_at', { mode: 'timestamp' }),
    cancelledAt: integer('cancelled_at', { mode: 'timestamp' }),
    createdAt: integer('created_at', { mode: 'timestamp' })
      .notNull()
      .$default(() => new Date()),
    updatedAt: integer('updated_at', { mode: 'timestamp' }),
  },
  (t) => [
    uniqueIndex('delivery_requests_no_udx').on(t.requestNo),
    index('delivery_requests_user_idx').on(t.userId, t.createdAt),
    index('delivery_requests_status_idx').on(t.status, t.createdAt),
  ],
);

export const deliveryRequestItems = table(
  'delivery_request_items',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => createId()),
    requestId: text('request_id')
      .notNull()
      .references(() => deliveryRequests.id, { onDelete: 'cascade' }),
    userCardId: text('user_card_id')
      .notNull()
      .references(() => userMysteryCards.id),
    cardName: text('card_name').notNull(),
    cardRarity: text('card_rarity', { enum: MYSTERY_RARITIES }).notNull(),
    cardImageUrl: text('card_image_url'),
    createdAt: integer('created_at', { mode: 'timestamp' })
      .notNull()
      .$default(() => new Date()),
  },
  (t) => [index('delivery_request_items_request_idx').on(t.requestId), index('delivery_request_items_card_idx').on(t.userCardId)],
);

export type MysteryPack = typeof mysteryPacks.$inferSelect;
export type NewMysteryPack = typeof mysteryPacks.$inferInsert;
export type MysteryPackCard = typeof mysteryPackCards.$inferSelect;
export type NewMysteryPackCard = typeof mysteryPackCards.$inferInsert;
export type MysteryPull = typeof mysteryPulls.$inferSelect;
export type UserMysteryCard = typeof userMysteryCards.$inferSelect;
export type DeliveryRequest = typeof deliveryRequests.$inferSelect;
export type DeliveryRequestItem = typeof deliveryRequestItems.$inferSelect;
