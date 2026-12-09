import { createId } from '@paralleldrive/cuid2';
import { sql } from 'drizzle-orm';
import { integer, sqliteTable as table, text, uniqueIndex } from 'drizzle-orm/sqlite-core';

// Only ONE account is ACTIVE (used for payments) at a time — enforced by payment_accounts_one_active_udx
// (migrations/20261210150000_payment_single_active.sql). isDefault mirrors status = 'ACTIVE'.
// bankCode 'KHAC' = bank typed by hand ("Ngân hàng khác"), see ~/lib/vn-banks.
export const paymentAccounts = table(
  'payment_accounts',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => createId()),
    bankCode: text('bank_code').notNull(), // e.g. MB, VCB, TCB
    bankName: text('bank_name').notNull(),
    accountNo: text('account_no').notNull(),
    accountName: text('account_name').notNull(),
    // Admin-uploaded QR image (R2 URL). When set, shown instead of the generated VietQR.
    qrImageUrl: text('qr_image_url'),
    note: text('note'),
    isDefault: integer('is_default', { mode: 'boolean' }).notNull().default(false),
    status: text('status', { enum: ['ACTIVE', 'INACTIVE'] })
      .notNull()
      .default('ACTIVE'),
    createdAt: integer('created_at', { mode: 'timestamp' })
      .notNull()
      .$default(() => new Date()),
    updatedAt: integer('updated_at', { mode: 'timestamp' }),
    deletedAt: integer('deleted_at', { mode: 'timestamp' }),
  },
  (t) => [
    uniqueIndex('payment_accounts_one_active_udx')
      .on(t.status)
      .where(sql`${t.status} = 'ACTIVE' AND ${t.deletedAt} IS NULL`),
  ],
);

export type PaymentAccount = typeof paymentAccounts.$inferSelect;
