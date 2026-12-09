import { createId } from '@paralleldrive/cuid2';
import { sql } from 'drizzle-orm';
import { index, integer, sqliteTable as table, text, uniqueIndex } from 'drizzle-orm/sqlite-core';
import { paymentAccounts } from './payment_account';
import { users } from './user';

// Schema source of truth: migrations/20261209090000_vca_wallet_mystery.sql

export const WALLET_TOPUP_STATUSES = ['PENDING', 'AWAITING_VERIFY', 'APPROVED', 'REJECTED', 'CANCELLED'] as const;
export const WALLET_TX_TYPES = ['TOPUP', 'PACK_OPEN', 'SHOP_ORDER', 'GRADING_FEE', 'DELIVERY_FEE', 'REFUND', 'ADJUSTMENT'] as const;
export const WALLET_TX_STATUSES = ['PENDING', 'APPROVED', 'REJECTED'] as const;

export const walletTopups = table(
  'wallet_topups',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => createId()),
    code: text('code').notNull(),
    transferContent: text('transfer_content').notNull(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id),
    paymentAccountId: text('payment_account_id').references(() => paymentAccounts.id, { onDelete: 'set null' }),
    amount: integer('amount').notNull(),
    status: text('status', { enum: WALLET_TOPUP_STATUSES }).notNull().default('PENDING'),
    source: text('source', { enum: ['MANUAL', 'SEPAY'] })
      .notNull()
      .default('MANUAL'),
    proofUrl: text('proof_url'),
    customerNote: text('customer_note'),
    customerConfirmedAt: integer('customer_confirmed_at', { mode: 'timestamp' }),
    reviewedBy: text('reviewed_by').references(() => users.id, { onDelete: 'set null' }),
    reviewedAt: integer('reviewed_at', { mode: 'timestamp' }),
    rejectReason: text('reject_reason'),
    sepayTransactionId: text('sepay_transaction_id'),
    receivedAmount: integer('received_amount'),
    createdAt: integer('created_at', { mode: 'timestamp' })
      .notNull()
      .$default(() => new Date()),
    updatedAt: integer('updated_at', { mode: 'timestamp' }),
  },
  (t) => [
    uniqueIndex('wallet_topups_code_udx').on(t.code),
    uniqueIndex('wallet_topups_transfer_content_udx').on(t.transferContent),
    uniqueIndex('wallet_topups_sepay_tx_udx')
      .on(t.sepayTransactionId)
      .where(sql`${t.sepayTransactionId} IS NOT NULL`),
    index('wallet_topups_user_idx').on(t.userId),
    index('wallet_topups_status_idx').on(t.status, t.createdAt),
  ],
);

export const walletTransactions = table(
  'wallet_transactions',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => createId()),
    userId: text('user_id')
      .notNull()
      .references(() => users.id),
    type: text('type', { enum: WALLET_TX_TYPES }).notNull(),
    /** Signed VND: positive = credit, negative = debit. */
    amount: integer('amount').notNull(),
    balanceAfter: integer('balance_after'),
    status: text('status', { enum: WALLET_TX_STATUSES }).notNull().default('APPROVED'),
    refType: text('ref_type'),
    refId: text('ref_id'),
    description: text('description'),
    actorId: text('actor_id').references(() => users.id, { onDelete: 'set null' }),
    createdAt: integer('created_at', { mode: 'timestamp' })
      .notNull()
      .$default(() => new Date()),
  },
  (t) => [
    index('wallet_tx_user_idx').on(t.userId, t.createdAt),
    index('wallet_tx_type_created_idx').on(t.type, t.createdAt),
    uniqueIndex('wallet_tx_ref_udx')
      .on(t.type, t.refType, t.refId)
      .where(sql`${t.refId} IS NOT NULL`),
  ],
);

export type WalletTopup = typeof walletTopups.$inferSelect;
export type NewWalletTopup = typeof walletTopups.$inferInsert;
export type WalletTransaction = typeof walletTransactions.$inferSelect;
export type NewWalletTransaction = typeof walletTransactions.$inferInsert;
