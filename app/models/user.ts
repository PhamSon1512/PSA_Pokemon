import { createId } from '@paralleldrive/cuid2';
import { sql } from 'drizzle-orm';
import { index, integer, sqliteTable as table, text, uniqueIndex } from 'drizzle-orm/sqlite-core';
import { roles } from './rbac';

export const users = table(
  'users',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => createId()),
    email: text('email').notNull(), // unique enforced via partial index (active users only)
    password: text('password').notNull(),
    firstName: text('first_name'),
    lastName: text('last_name'),
    fullName: text('full_name'),
    name: text('name').notNull(),
    phone: text('phone').notNull(),
    provinceId: text('province_id'),
    districtId: text('district_id'),
    wardId: text('ward_id'),
    detailedAddress: text('detailed_address'),
    addressType: text('address_type'),
    avatar: text('avatar'),
    // SEC-8: 'set null' instead of 'set default' — SQLite does not support ON DELETE SET DEFAULT.
    // LOGIC-19: role 'user' MUST be seeded in DB before any signup — FK will fail otherwise.
    role: text('role')
      .default('user')
      .references(() => roles.slug, { onDelete: 'set null' }),
    status: text('status', { enum: ['ACTIVE', 'LOCKED'] })
      .notNull()
      .default('ACTIVE'),
    lockedAt: integer('locked_at', { mode: 'timestamp' }),
    // Null until the 6-digit code mailed at sign-up is entered. Accounts older than the feature are set verified.
    emailVerifiedAt: integer('email_verified_at', { mode: 'timestamp' }),
    // VCA wallet (VND). Mutate only inside db.batch(); DB trigger aborts if it goes negative.
    walletBalance: integer('wallet_balance').notNull().default(0),
    // LOGIC-18: stores SHA-256(refreshJWT), NOT the plain JWT.
    // Direct DB inserts MUST also store a hash — plain tokens will break auth.
    refreshToken: text('refresh_token'),
    createdAt: integer('created_at', { mode: 'timestamp' })
      .notNull()
      .$default(() => new Date()),
    updatedAt: integer('updated_at', { mode: 'timestamp' }),
    deletedAt: integer('deleted_at', { mode: 'timestamp' }),
  },
  (t) => [
    // LOGIC-14: partial unique index — only active (non-deleted) users must have unique emails.
    // Soft-deleted users can free up their email for re-registration.
    index('user_deleted_at_idx').on(t.deletedAt),
    uniqueIndex('users_email_active_udx')
      .on(t.email)
      .where(sql`${t.deletedAt} IS NULL`),
    uniqueIndex('users_phone_active_udx')
      .on(t.phone)
      .where(sql`${t.deletedAt} IS NULL`),
  ],
);

/** One live sign-up code per user (SHA-256 only); a resend replaces the row. */
export const emailVerificationCodes = table('email_verification_codes', {
  userId: text('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  codeHash: text('code_hash').notNull(),
  expiresAt: integer('expires_at', { mode: 'timestamp' }).notNull(),
  attempts: integer('attempts').notNull().default(0),
  sentAt: integer('sent_at', { mode: 'timestamp' }).notNull(),
});

/** One live forgot-password link per user (SHA-256 of the token only); a new request replaces the row. */
export const passwordResetTokens = table('password_reset_tokens', {
  userId: text('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  tokenHash: text('token_hash').notNull().unique(),
  expiresAt: integer('expires_at', { mode: 'timestamp' }).notNull(),
  sentAt: integer('sent_at', { mode: 'timestamp' }).notNull(),
});
