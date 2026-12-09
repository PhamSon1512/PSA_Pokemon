import type { DrizzleDb } from '../db';
import type { PaymentAccountErrors, PaymentAccountInput } from '~/lib/vn-banks';
import { createId } from '@paralleldrive/cuid2';
import { and, desc, eq, isNull, ne, sql } from 'drizzle-orm';
import { validatePaymentAccount } from '~/lib/vn-banks';
import { paymentAccounts } from '~/models';
import { NotFoundError, ValidationError } from '../errors';

/**
 * Receiving bank accounts for VietQR top-ups / payments.
 * Rule: exactly one account is ACTIVE ("đang nhận tiền") at a time. Turning one on turns every other
 * off in the same D1 batch (atomic); the partial unique index payment_accounts_one_active_udx is the
 * last line of defence. `isDefault` mirrors `status = 'ACTIVE'` for older readers.
 */

/** Thrown with per-field messages so the admin dialog can show them at the fields. */
export class PaymentAccountValidationError extends ValidationError {
  constructor(public fieldErrors: PaymentAccountErrors) {
    super(Object.values(fieldErrors)[0] ?? 'Thông tin tài khoản chưa hợp lệ', 'VALIDATION_FAILED');
  }
}

export async function listPaymentAccounts(db: DrizzleDb) {
  return db
    .select()
    .from(paymentAccounts)
    .where(isNull(paymentAccounts.deletedAt))
    .orderBy(sql`CASE WHEN ${paymentAccounts.status} = 'ACTIVE' THEN 0 ELSE 1 END`, desc(paymentAccounts.createdAt));
}

/** The account customers transfer to (the single active one). */
export async function getDefaultPaymentAccount(db: DrizzleDb) {
  const [account] = await db
    .select()
    .from(paymentAccounts)
    .where(and(isNull(paymentAccounts.deletedAt), eq(paymentAccounts.status, 'ACTIVE')))
    .orderBy(desc(paymentAccounts.isDefault), desc(paymentAccounts.createdAt))
    .limit(1);
  return account ?? null;
}

async function getExisting(db: DrizzleDb, id: string) {
  const [existing] = await db
    .select()
    .from(paymentAccounts)
    .where(and(eq(paymentAccounts.id, id), isNull(paymentAccounts.deletedAt)))
    .limit(1);
  if (!existing) throw new NotFoundError('Tài khoản thanh toán không tồn tại');
  return existing;
}

function deactivateOthers(db: DrizzleDb, keepId: string, now: Date) {
  return db
    .update(paymentAccounts)
    .set({ status: 'INACTIVE', isDefault: false, updatedAt: now })
    .where(and(ne(paymentAccounts.id, keepId), eq(paymentAccounts.status, 'ACTIVE')));
}

type CreateInput = PaymentAccountInput & { isDefault?: boolean; status?: 'ACTIVE' | 'INACTIVE' };

/**
 * Create an account. QR image is required. It becomes the active account when asked
 * (status ACTIVE / isDefault) or when no account is active yet.
 */
export async function createPaymentAccount(db: DrizzleDb, data: CreateInput) {
  const { value, errors } = validatePaymentAccount(data);
  if (Object.keys(errors).length) throw new PaymentAccountValidationError(errors);

  const current = await getDefaultPaymentAccount(db);
  const active = data.status === 'ACTIVE' || data.isDefault === true || !current;
  const id = createId();
  const now = new Date();
  const insert = db
    .insert(paymentAccounts)
    .values({ id, ...value, status: active ? 'ACTIVE' : 'INACTIVE', isDefault: active, createdAt: now, updatedAt: now });
  if (active) await db.batch([deactivateOthers(db, id, now), insert] as any);
  else await insert;
  return getExisting(db, id);
}

/** Turn an account on (all others off, atomically) or off. */
export async function setPaymentAccountActive(db: DrizzleDb, id: string, active: boolean) {
  await getExisting(db, id);
  const now = new Date();
  if (active) {
    await db.batch([
      deactivateOthers(db, id, now),
      db.update(paymentAccounts).set({ status: 'ACTIVE', isDefault: true, updatedAt: now }).where(eq(paymentAccounts.id, id)),
    ] as any);
  } else {
    await db
      .update(paymentAccounts)
      .set({ status: 'INACTIVE', isDefault: false, updatedAt: now })
      .where(eq(paymentAccounts.id, id));
  }
  return getExisting(db, id);
}

type UpdateInput = Partial<CreateInput>;

/**
 * Edit details and/or the active flag. Detail edits are validated as a whole (QR still required:
 * an unchanged QR keeps the stored one).
 */
export async function updatePaymentAccount(db: DrizzleDb, id: string, data: UpdateInput) {
  const existing = await getExisting(db, id);
  const detailKeys = ['bankCode', 'bankName', 'accountNo', 'accountName', 'qrImageUrl', 'note'] as const;
  const touchesDetails = detailKeys.some((k) => data[k] !== undefined);

  if (touchesDetails) {
    const merged: PaymentAccountInput = {
      bankCode: data.bankCode ?? existing.bankCode,
      bankName: data.bankName ?? existing.bankName,
      accountNo: data.accountNo ?? existing.accountNo,
      accountName: data.accountName ?? existing.accountName,
      qrImageUrl: data.qrImageUrl !== undefined ? data.qrImageUrl : existing.qrImageUrl,
      note: data.note !== undefined ? data.note : existing.note,
    };
    const { value, errors } = validatePaymentAccount(merged);
    if (Object.keys(errors).length) throw new PaymentAccountValidationError(errors);
    await db
      .update(paymentAccounts)
      .set({ ...value, updatedAt: new Date() })
      .where(eq(paymentAccounts.id, id));
  }

  const wantActive = data.status !== undefined ? data.status === 'ACTIVE' : data.isDefault === true ? true : undefined;
  if (wantActive !== undefined && wantActive !== (existing.status === 'ACTIVE')) {
    return setPaymentAccountActive(db, id, wantActive);
  }
  return getExisting(db, id);
}

export async function deletePaymentAccount(db: DrizzleDb, id: string) {
  const existing = await getExisting(db, id);
  if (existing.status === 'ACTIVE') {
    throw new ValidationError(
      'Tài khoản đang nhận tiền nên chưa xoá được. Hãy bật tài khoản khác (hoặc tắt tài khoản này) trước.',
      'VALIDATION_FAILED',
    );
  }
  await db
    .update(paymentAccounts)
    .set({ deletedAt: new Date(), updatedAt: new Date(), isDefault: false })
    .where(eq(paymentAccounts.id, id));
  return true;
}

/** Undo a soft delete (toast "Hoàn tác"). Restored accounts come back switched off. */
export async function restorePaymentAccount(db: DrizzleDb, id: string) {
  await db
    .update(paymentAccounts)
    .set({ deletedAt: null, status: 'INACTIVE', isDefault: false, updatedAt: new Date() })
    .where(eq(paymentAccounts.id, id));
  return true;
}
