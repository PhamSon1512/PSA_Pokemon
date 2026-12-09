/**
 * Admin helpers for the wallet top-up review page (Duyệt nạp ví).
 * Approve / reject always go through wallet.service (approveTopup / rejectTopup).
 */
import type { DrizzleD1Database } from 'drizzle-orm/d1';
import { createId } from '@paralleldrive/cuid2';
import { and, count, eq, gte, inArray, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/sqlite-core';
import { MANUAL_CREDIT_PREFIX } from '~/lib/wallet';
import { notifications, paymentAccounts, users, walletTopups } from '~/models';
import { AuthorizationError, NotFoundError, ValidationError } from '../errors';
import { recordAuditLog, recordAuditLogs } from './audit-log.service';
import { approveTopup, getWalletConfig } from './wallet.service';

type Db = DrizzleD1Database<any>;
type Actor = { id: string; email?: string | null; ip?: string | null };

const vnd = (n: number) => `${n.toLocaleString('vi-VN')} ₫`;
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export { MANUAL_CREDIT_PREFIX };

function genCode() {
  const bytes = new Uint8Array(7);
  crypto.getRandomValues(bytes);
  let out = 'NAP';
  for (const b of bytes) out += CODE_ALPHABET[b % CODE_ALPHABET.length];
  return out;
}

/** Count + sum per status, plus what was credited today (for the KPI strip). */
export async function topupKpis(db: Db) {
  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);
  const [rows, [today]] = await Promise.all([
    db
      .select({
        status: walletTopups.status,
        n: count(),
        amount: sql<number>`coalesce(sum(coalesce(${walletTopups.receivedAmount}, ${walletTopups.amount})), 0)`,
      })
      .from(walletTopups)
      .groupBy(walletTopups.status),
    db
      .select({ n: count(), amount: sql<number>`coalesce(sum(${walletTopups.receivedAmount}), 0)` })
      .from(walletTopups)
      .where(and(eq(walletTopups.status, 'APPROVED'), gte(walletTopups.reviewedAt, startOfDay))),
  ]);
  const byStatus: Record<string, { n: number; amount: number }> = {};
  for (const r of rows as any[]) byStatus[r.status] = { n: Number(r.n), amount: Number(r.amount) };
  return { byStatus, today: { n: Number(today?.n ?? 0), amount: Number(today?.amount ?? 0) } };
}

export async function getTopupAdmin(db: Db, id: string) {
  const reviewer = alias(users, 'reviewer');
  const [row] = await db
    .select({
      topup: walletTopups,
      userName: users.name,
      userEmail: users.email,
      userPhone: users.phone,
      walletBalance: users.walletBalance,
      bankName: paymentAccounts.bankName,
      accountNo: paymentAccounts.accountNo,
      accountName: paymentAccounts.accountName,
      reviewerName: reviewer.name,
      reviewerEmail: reviewer.email,
    })
    .from(walletTopups)
    .innerJoin(users, eq(users.id, walletTopups.userId))
    .leftJoin(paymentAccounts, eq(paymentAccounts.id, walletTopups.paymentAccountId))
    .leftJoin(reviewer, eq(reviewer.id, walletTopups.reviewedBy))
    .where(eq(walletTopups.id, id))
    .limit(1);
  if (!row) throw new NotFoundError('Không tìm thấy lệnh nạp');
  return {
    ...row.topup,
    userName: row.userName,
    userEmail: row.userEmail,
    userPhone: row.userPhone,
    walletBalance: Number(row.walletBalance ?? 0),
    bankName: row.bankName,
    accountNo: row.accountNo,
    accountName: row.accountName,
    reviewerName: row.reviewerName,
    reviewerEmail: row.reviewerEmail,
    isManualCredit: row.topup.transferContent.startsWith(`${MANUAL_CREDIT_PREFIX} `),
  };
}

export function validateManualCredit(input: { userId?: string; amount?: number; reason?: string }) {
  const errors: Record<string, string> = {};
  if (!input.userId) errors.userId = 'Chọn khách hàng cần cộng tiền';
  const amount = Number(input.amount);
  if (!Number.isInteger(amount) || amount <= 0) errors.amount = 'Nhập số tiền cần cộng (lớn hơn 0 ₫)';
  else if (amount > 500_000_000) errors.amount = 'Mỗi lần cộng tối đa 500.000.000 ₫';
  if (!input.reason || input.reason.trim().length < 5)
    errors.reason = 'Ghi lý do cộng tiền (tối thiểu 5 ký tự), ví dụ: "Khách CK thiếu nội dung, đã đối chiếu sao kê"';
  return errors;
}

/**
 * Admin credits a customer's wallet without a customer-created request.
 * Creates a top-up record and approves it through wallet.service.approveTopup, so the wallet,
 * ledger (TOPUP), notification and audit log are exactly the same as for a normal approval.
 */
export async function createManualCredit(db: Db, actor: Actor, input: { userId: string; amount: number; reason: string }) {
  const errors = validateManualCredit(input);
  if (Object.keys(errors).length) return { errors };
  // Creating money without a bank transfer: superadmin only, never into one's own wallet (role read from the DB).
  const [me] = await db.select({ role: users.role }).from(users).where(eq(users.id, actor.id)).limit(1);
  if (me?.role !== 'superadmin') {
    throw new AuthorizationError('Chỉ Superadmin được cộng tiền thủ công vào ví khách.');
  }
  if (input.userId === actor.id) return { errors: { userId: 'Không thể tự cộng tiền vào ví của chính mình' } };
  const [customer] = await db.select({ id: users.id, email: users.email }).from(users).where(eq(users.id, input.userId)).limit(1);
  if (!customer) return { errors: { userId: 'Không tìm thấy khách hàng' } };
  await getWalletConfig(db); // keeps settings warm; prefix is not used for manual credits

  let id: string | null = null;
  let code = '';
  for (let attempt = 0; attempt < 5 && !id; attempt++) {
    code = genCode();
    try {
      const [created] = await db
        .insert(walletTopups)
        .values({
          id: createId(),
          code,
          transferContent: `${MANUAL_CREDIT_PREFIX} ${code}`,
          userId: input.userId,
          paymentAccountId: null,
          amount: input.amount,
          status: 'AWAITING_VERIFY',
          source: 'MANUAL',
          customerNote: `Admin cộng tay: ${input.reason.trim()}`,
          createdAt: new Date(),
        })
        .returning({ id: walletTopups.id });
      id = created.id;
    } catch (err: any) {
      if (!String(err?.message ?? '').includes('UNIQUE')) throw err;
    }
  }
  if (!id) throw new ValidationError('Không tạo được mã nạp, vui lòng thử lại', 'VALIDATION_FAILED');

  await approveTopup(db, id, {
    actorId: actor.id,
    actorEmail: actor.email ?? null,
    receivedAmount: input.amount,
    note: input.reason.trim(),
    ip: actor.ip ?? null,
  });
  await recordAuditLog(db, {
    actorId: actor.id,
    actorEmail: actor.email ?? null,
    action: 'wallet.manual_credit',
    resource: 'wallet_topups',
    resourceId: id,
    summary: `Cộng tay ${vnd(input.amount)} vào ví ${customer.email} (${code}): ${input.reason.trim()}`,
    metadata: { userId: input.userId, amount: input.amount },
    ip: actor.ip ?? null,
  });
  return { id, code };
}

/** Admin cancels open (unprocessed) requests. Nothing was credited, so no wallet change. */
export async function cancelTopupsAdmin(db: Db, actor: Actor, ids: string[], reason?: string | null) {
  const open = await db
    .select({ id: walletTopups.id, code: walletTopups.code, userId: walletTopups.userId, amount: walletTopups.amount })
    .from(walletTopups)
    .where(and(inArray(walletTopups.id, ids), inArray(walletTopups.status, ['PENDING', 'AWAITING_VERIFY'])));
  if (open.length === 0) throw new ValidationError('Không có lệnh nào đang chờ xử lý để hủy', 'VALIDATION_FAILED');
  const now = new Date();
  const note = reason?.trim();
  await db.batch([
    db
      .update(walletTopups)
      .set({
        status: 'CANCELLED',
        rejectReason: note || 'Quản trị viên đã hủy lệnh',
        reviewedBy: actor.id,
        reviewedAt: now,
        updatedAt: now,
      })
      .where(
        and(
          inArray(
            walletTopups.id,
            open.map((t) => t.id),
          ),
          inArray(walletTopups.status, ['PENDING', 'AWAITING_VERIFY']),
        ),
      ),
    ...open.map((t) =>
      db.insert(notifications).values({
        id: createId(),
        userId: t.userId,
        type: 'wallet',
        refType: 'wallet_topup',
        refId: t.id,
        title: `Lệnh nạp ${t.code} đã được hủy`,
        body: note ? `Lý do: ${note}` : 'Lệnh nạp chưa được thanh toán nên đã được hủy. Bạn có thể tạo lệnh mới bất cứ lúc nào.',
        createdAt: now,
      }),
    ),
  ] as any);
  await recordAuditLogs(
    db,
    open.map((t) => ({
      actorId: actor.id,
      actorEmail: actor.email ?? null,
      action: 'wallet.topup_cancelled',
      resource: 'wallet_topups',
      resourceId: t.id,
      summary: `Hủy lệnh nạp ${t.code} (${vnd(t.amount)})${note ? `: ${note}` : ''}`,
      ip: actor.ip ?? null,
    })),
  );
  return { done: open.length, skipped: ids.length - open.length };
}
