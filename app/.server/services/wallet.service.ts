import type { DrizzleD1Database } from 'drizzle-orm/d1';
import { createId } from '@paralleldrive/cuid2';
import { and, count, desc, eq, inArray, like, or, sql } from 'drizzle-orm';
import {
  gradingEvents,
  gradingSubmissions,
  notifications,
  orderEvents,
  orders,
  paymentAccounts,
  settings,
  users,
  WALLET_TOPUP_STATUSES,
  WALLET_TX_TYPES,
  walletTopups,
  walletTransactions,
} from '~/models';
import { batchGuard, isGuardError } from '../batch-guard';
import { AuthorizationError, ConflictError, NotFoundError, ValidationError } from '../errors';
import { recordAuditLog } from './audit-log.service';
import { getDefaultPaymentAccount } from './payment-account.service';

type Db = DrizzleD1Database<any>;
type WalletTxType = (typeof WALLET_TX_TYPES)[number];
type TopupStatus = (typeof WALLET_TOPUP_STATUSES)[number];

const OPEN_TOPUP_STATUSES: TopupStatus[] = ['PENDING', 'AWAITING_VERIFY'];
const MAX_OPEN_TOPUPS_PER_USER = 5;
/** Matches codes produced by generateTopupCode(): NAP + 7 chars from CODE_ALPHABET. */
export const TOPUP_CODE_REGEX = /NAP[A-HJ-NP-Z2-9]{7}/;
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O/1/I to avoid misreading

const vnd = (n: number) => `${n.toLocaleString('vi-VN')} ₫`;

// ─── Config ────────────────────────────────────────────────────────────────────

export interface WalletConfig {
  prefix: string;
  minTopup: number;
  maxTopup: number;
  /**
   * "Nội dung chuyển khoản theo cú pháp" (admin → Thanh toán VietQR). ON: the customer must transfer
   * with "PREFIX CODE" so the admin can match it. OFF: any content; the admin matches by amount/time.
   */
  requireContent: boolean;
}

export const WALLET_SETTING_KEYS = [
  'wallet.topup_prefix',
  'wallet.topup_min',
  'wallet.topup_max',
  'wallet.require_transfer_content',
];

export async function getWalletConfig(db: Db): Promise<WalletConfig> {
  const rows = await db.select().from(settings).where(inArray(settings.key, WALLET_SETTING_KEYS));
  const map = new Map(rows.map((r: any) => [r.key, r.value ?? '']));
  const num = (v: string | undefined, fallback: number) => {
    const n = Number(v);
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : fallback;
  };
  const prefix = (map.get('wallet.topup_prefix') || 'VCA').replace(/[^A-Za-z0-9]/g, '').toUpperCase() || 'VCA';
  return {
    prefix,
    minTopup: num(map.get('wallet.topup_min'), 10_000),
    maxTopup: num(map.get('wallet.topup_max'), 50_000_000),
    requireContent: map.get('wallet.require_transfer_content') !== 'false',
  };
}

function generateTopupCode(): string {
  const bytes = new Uint8Array(7);
  crypto.getRandomValues(bytes);
  let out = 'NAP';
  for (const b of bytes) out += CODE_ALPHABET[b % CODE_ALPHABET.length];
  return out;
}

// ─── Error mapping for batch failures (DB triggers / unique indexes) ───────────

export function mapWalletDbError(err: unknown): never {
  const msg = String((err as any)?.message ?? err ?? '') + String((err as any)?.cause?.message ?? '');
  if (msg.includes('INSUFFICIENT_WALLET_BALANCE')) {
    throw new ValidationError('Số dư ví không đủ. Vui lòng nạp thêm tiền.', 'VALIDATION_FAILED');
  }
  if (msg.includes('TOPUP_ALREADY_FINALIZED')) {
    throw new ConflictError('Lệnh nạp này đã được xử lý trước đó.');
  }
  if (msg.includes('DELIVERY_CHANGED') || msg.includes('DELIVERY_ALREADY_CANCELLED')) {
    throw new ConflictError('Đơn giao thẻ vừa được cập nhật. Vui lòng tải lại trang và thử lại.');
  }
  if (msg.includes('UNIQUE constraint failed') && msg.includes('wallet_transactions')) {
    throw new ConflictError('Giao dịch này đã được ghi nhận trước đó.');
  }
  throw err;
}

// ─── Ledger statement builders (compose into a caller's db.batch) ─────────────

/** SQL that reads the user's balance at that point of the batch (after preceding updates). */
const balanceNow = (userId: string) => sql`(SELECT wallet_balance FROM users WHERE id = ${userId})`;

interface LedgerEntry {
  userId: string;
  type: WalletTxType;
  /** Positive VND amount; direction is given by `credit`. */
  amount: number;
  credit: boolean;
  refType: string;
  refId: string;
  description: string;
  actorId?: string | null;
  txId?: string;
  now?: Date;
}

/**
 * Returns [balance update, ledger insert] to embed in a db.batch().
 * A debit that would make the balance negative aborts the whole batch (DB trigger),
 * and the unique (type, ref_type, ref_id) index makes each entry idempotent.
 */
export function buildLedgerOps(db: Db, e: LedgerEntry) {
  if (!Number.isInteger(e.amount) || e.amount <= 0) {
    throw new ValidationError('Số tiền giao dịch không hợp lệ', 'VALIDATION_FAILED');
  }
  const signed = e.credit ? e.amount : -e.amount;
  const now = e.now ?? new Date();
  return [
    db
      .update(users)
      .set({ walletBalance: sql`${users.walletBalance} + ${signed}`, updatedAt: now })
      .where(eq(users.id, e.userId)),
    db.insert(walletTransactions).values({
      id: e.txId ?? createId(),
      userId: e.userId,
      type: e.type,
      amount: signed,
      balanceAfter: balanceNow(e.userId) as any,
      status: 'APPROVED',
      refType: e.refType,
      refId: e.refId,
      description: e.description,
      actorId: e.actorId ?? null,
      createdAt: now,
    }),
  ] as const;
}

function notify(db: Db, userId: string, title: string, body: string, refType: string, refId: string, now: Date) {
  return db.insert(notifications).values({
    id: createId(),
    userId,
    type: 'wallet',
    refType,
    refId,
    title,
    body,
    createdAt: now,
  });
}

// ─── Customer: wallet & top-ups ───────────────────────────────────────────────

export async function getWalletBalance(db: Db, userId: string): Promise<number> {
  const [row] = await db.select({ balance: users.walletBalance }).from(users).where(eq(users.id, userId)).limit(1);
  if (!row) throw new NotFoundError('Không tìm thấy tài khoản');
  return row.balance ?? 0;
}

async function withPaymentAccount<T extends { paymentAccountId: string | null }>(db: Db, topup: T) {
  if (!topup.paymentAccountId) return { ...topup, paymentAccount: null };
  const [acc] = await db.select().from(paymentAccounts).where(eq(paymentAccounts.id, topup.paymentAccountId)).limit(1);
  return { ...topup, paymentAccount: acc ?? null };
}

export async function createTopup(db: Db, userId: string, input: { amount: number; customerNote?: string | null }) {
  const config = await getWalletConfig(db);
  const amount = Math.floor(Number(input.amount));
  if (!Number.isFinite(amount) || amount < config.minTopup || amount > config.maxTopup) {
    throw new ValidationError(`Số tiền nạp phải từ ${vnd(config.minTopup)} đến ${vnd(config.maxTopup)}`, 'VALIDATION_FAILED');
  }

  const [{ open }] = await db
    .select({ open: count() })
    .from(walletTopups)
    .where(and(eq(walletTopups.userId, userId), inArray(walletTopups.status, OPEN_TOPUP_STATUSES)));
  if (open >= MAX_OPEN_TOPUPS_PER_USER) {
    throw new ValidationError(
      `Bạn đang có ${open} lệnh nạp chưa xử lý. Vui lòng hoàn tất hoặc hủy bớt trước khi tạo lệnh mới.`,
      'VALIDATION_FAILED',
    );
  }

  const account = await getDefaultPaymentAccount(db as any);
  if (!account) {
    throw new ValidationError('Hệ thống chưa cấu hình tài khoản nhận tiền. Vui lòng liên hệ hỗ trợ.', 'VALIDATION_FAILED');
  }

  // Retry on the (very unlikely) code collision — unique index is the real guard.
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = generateTopupCode();
    try {
      const [created] = await db
        .insert(walletTopups)
        .values({
          id: createId(),
          code,
          // OFF mode stores the bare code: a reference for the admin, not something the customer must type
          // (see isTransferContentRequired in ~/lib/wallet).
          transferContent: config.requireContent ? `${config.prefix} ${code}` : code,
          userId,
          paymentAccountId: account.id,
          amount,
          status: 'PENDING',
          source: 'MANUAL',
          customerNote: input.customerNote?.trim() || null,
          createdAt: new Date(),
        })
        .returning();
      return { ...created, paymentAccount: account, contentRequired: config.requireContent };
    } catch (err: any) {
      if (!String(err?.message ?? '').includes('UNIQUE')) throw err;
    }
  }
  throw new ConflictError('Không thể sinh mã nạp tiền, vui lòng thử lại.');
}

async function getOwnTopup(db: Db, userId: string, id: string) {
  const [topup] = await db
    .select()
    .from(walletTopups)
    .where(and(eq(walletTopups.id, id), eq(walletTopups.userId, userId)))
    .limit(1);
  if (!topup) throw new NotFoundError('Không tìm thấy lệnh nạp');
  return topup;
}

export async function getMyTopup(db: Db, userId: string, id: string) {
  return withPaymentAccount(db, await getOwnTopup(db, userId, id));
}

/** Customer says "I have transferred" → queue for admin verification. */
export async function confirmTopupTransferred(
  db: Db,
  userId: string,
  id: string,
  proofUrl?: string | null,
  /** Runs once, only when this call moved the top-up to AWAITING_VERIFY (not on a repeat click). */
  onConfirmed?: (topup: typeof walletTopups.$inferSelect) => void,
) {
  const topup = await getOwnTopup(db, userId, id);
  if (topup.status === 'AWAITING_VERIFY') return topup;
  if (topup.status !== 'PENDING')
    throw new ValidationError('Lệnh nạp không còn ở trạng thái chờ chuyển khoản', 'VALIDATION_FAILED');
  const now = new Date();
  const [updated] = await db
    .update(walletTopups)
    .set({ status: 'AWAITING_VERIFY', customerConfirmedAt: now, proofUrl: proofUrl || topup.proofUrl, updatedAt: now })
    .where(and(eq(walletTopups.id, id), eq(walletTopups.status, 'PENDING')))
    .returning();
  if (updated) onConfirmed?.(updated);
  return updated ?? topup;
}

export async function cancelMyTopup(db: Db, userId: string, id: string) {
  const topup = await getOwnTopup(db, userId, id);
  if (!OPEN_TOPUP_STATUSES.includes(topup.status)) {
    throw new ValidationError('Chỉ có thể hủy lệnh nạp chưa được xử lý', 'VALIDATION_FAILED');
  }
  const now = new Date();
  try {
    const [updated] = await db
      .update(walletTopups)
      .set({ status: 'CANCELLED', updatedAt: now })
      .where(and(eq(walletTopups.id, id), inArray(walletTopups.status, OPEN_TOPUP_STATUSES)))
      .returning();
    return updated ?? topup;
  } catch (err) {
    mapWalletDbError(err);
  }
}

export async function listMyTopups(db: Db, userId: string, opts: { limit?: number; offset?: number } = {}) {
  const limit = Math.min(Math.max(opts.limit ?? 20, 1), 100);
  const offset = Math.max(opts.offset ?? 0, 0);
  return db
    .select()
    .from(walletTopups)
    .where(eq(walletTopups.userId, userId))
    .orderBy(desc(walletTopups.createdAt))
    .limit(limit)
    .offset(offset);
}

export async function listMyWalletTransactions(
  db: Db,
  userId: string,
  opts: { limit?: number; offset?: number; type?: string } = {},
) {
  const limit = Math.min(Math.max(opts.limit ?? 20, 1), 100);
  const offset = Math.max(opts.offset ?? 0, 0);
  const conds = [eq(walletTransactions.userId, userId)];
  if (opts.type && opts.type !== 'all' && (WALLET_TX_TYPES as readonly string[]).includes(opts.type)) {
    conds.push(eq(walletTransactions.type, opts.type as WalletTxType));
  }
  const where = and(...conds);
  const [items, [{ total }]] = await Promise.all([
    db
      .select()
      .from(walletTransactions)
      .where(where)
      .orderBy(desc(walletTransactions.createdAt), desc(walletTransactions.id))
      .limit(limit)
      .offset(offset),
    db.select({ total: count() }).from(walletTransactions).where(where),
  ]);
  return { items, total, limit, offset };
}

// ─── Admin: top-up review ─────────────────────────────────────────────────────

export async function adminListTopups(db: Db, opts: { status?: string; search?: string; limit?: number; offset?: number } = {}) {
  const limit = Math.min(Math.max(opts.limit ?? 30, 1), 100);
  const offset = Math.max(opts.offset ?? 0, 0);
  const conds: any[] = [];
  if (opts.status && opts.status !== 'all') {
    if (opts.status === 'open') conds.push(inArray(walletTopups.status, OPEN_TOPUP_STATUSES));
    else if ((WALLET_TOPUP_STATUSES as readonly string[]).includes(opts.status)) {
      conds.push(eq(walletTopups.status, opts.status as TopupStatus));
    }
  }
  if (opts.search?.trim()) {
    const p = `%${opts.search.trim()}%`;
    conds.push(
      or(
        like(walletTopups.code, p),
        like(walletTopups.transferContent, p),
        like(users.email, p),
        like(users.name, p),
        like(users.phone, p),
      ),
    );
  }
  const where = conds.length ? and(...conds) : undefined;

  const [items, [{ total }], statusCounts] = await Promise.all([
    db
      .select({
        id: walletTopups.id,
        code: walletTopups.code,
        transferContent: walletTopups.transferContent,
        amount: walletTopups.amount,
        receivedAmount: walletTopups.receivedAmount,
        status: walletTopups.status,
        source: walletTopups.source,
        proofUrl: walletTopups.proofUrl,
        customerNote: walletTopups.customerNote,
        customerConfirmedAt: walletTopups.customerConfirmedAt,
        reviewedAt: walletTopups.reviewedAt,
        rejectReason: walletTopups.rejectReason,
        createdAt: walletTopups.createdAt,
        userId: users.id,
        userName: users.name,
        userEmail: users.email,
        userPhone: users.phone,
        bankName: paymentAccounts.bankName,
        accountNo: paymentAccounts.accountNo,
      })
      .from(walletTopups)
      .innerJoin(users, eq(users.id, walletTopups.userId))
      .leftJoin(paymentAccounts, eq(paymentAccounts.id, walletTopups.paymentAccountId))
      .where(where)
      .orderBy(desc(walletTopups.createdAt))
      .limit(limit)
      .offset(offset),
    db.select({ total: count() }).from(walletTopups).innerJoin(users, eq(users.id, walletTopups.userId)).where(where),
    db.select({ status: walletTopups.status, n: count() }).from(walletTopups).groupBy(walletTopups.status),
  ]);

  return {
    items,
    total,
    limit,
    offset,
    counts: Object.fromEntries(statusCounts.map((r: any) => [r.status, r.n])) as Record<string, number>,
  };
}

interface ApproveOptions {
  actorId?: string | null;
  actorEmail?: string | null;
  /** Amount actually received; defaults to the requested amount. */
  receivedAmount?: number | null;
  source?: 'MANUAL';
  ip?: string | null;
  note?: string | null;
}

/**
 * Credit a top-up into the customer's wallet. One atomic db.batch:
 * topup → APPROVED, balance += amount, ledger TOPUP row, notification.
 * Double approval is blocked by the TOPUP_ALREADY_FINALIZED trigger and the ledger unique index.
 */
export async function approveTopup(db: Db, id: string, opts: ApproveOptions = {}) {
  const [topup] = await db.select().from(walletTopups).where(eq(walletTopups.id, id)).limit(1);
  if (!topup) throw new NotFoundError('Không tìm thấy lệnh nạp');
  if (topup.status === 'APPROVED') return { topup, idempotent: true as const };
  if (!OPEN_TOPUP_STATUSES.includes(topup.status)) {
    throw new ValidationError('Lệnh nạp đã bị hủy hoặc từ chối, không thể duyệt', 'VALIDATION_FAILED');
  }

  const credit = Math.floor(Number(opts.receivedAmount ?? topup.amount));
  if (!Number.isFinite(credit) || credit <= 0) {
    throw new ValidationError('Số tiền thực nhận không hợp lệ', 'VALIDATION_FAILED');
  }

  // Money controls for a person approving (automatic bank matching has no actor):
  // nobody credits their own wallet, and only a superadmin may credit more than the customer asked for.
  if (opts.actorId) {
    if (opts.actorId === topup.userId) {
      throw new AuthorizationError('Không thể tự duyệt lệnh nạp vào ví của chính mình. Nhờ một quản trị viên khác duyệt.');
    }
    if (credit > topup.amount) {
      const [actor] = await db.select({ role: users.role }).from(users).where(eq(users.id, opts.actorId)).limit(1);
      if (actor?.role !== 'superadmin') {
        throw new ValidationError(
          `Số tiền thực nhận (${vnd(credit)}) lớn hơn số khách yêu cầu (${vnd(topup.amount)}). Chỉ Superadmin được duyệt vượt số yêu cầu.`,
          'VALIDATION_FAILED',
        );
      }
    }
  }

  const now = new Date();
  const source = opts.source ?? 'MANUAL';
  const ops = [
    db
      .update(walletTopups)
      .set({
        status: 'APPROVED',
        source,
        receivedAmount: credit,
        reviewedBy: opts.actorId ?? null,
        reviewedAt: now,
        updatedAt: now,
      })
      .where(and(eq(walletTopups.id, id), inArray(walletTopups.status, OPEN_TOPUP_STATUSES))),
    ...buildLedgerOps(db, {
      userId: topup.userId,
      type: 'TOPUP',
      amount: credit,
      credit: true,
      refType: 'wallet_topup',
      refId: topup.id,
      description: `Nạp ví ${topup.code}`,
      actorId: opts.actorId ?? null,
      now,
    }),
    notify(
      db,
      topup.userId,
      `Nạp ví thành công ${vnd(credit)}`,
      `Lệnh nạp ${topup.code} đã được xác nhận. Số dư ví đã được cộng ${vnd(credit)}.`,
      'wallet_topup',
      topup.id,
      now,
    ),
  ];

  try {
    await db.batch(ops as any);
  } catch (err) {
    mapWalletDbError(err);
  }

  await recordAuditLog(db, {
    actorId: opts.actorId ?? null,
    actorEmail: opts.actorEmail ?? null,
    action: 'wallet.topup_approved',
    resource: 'wallet_topups',
    resourceId: topup.id,
    summary: `Duyệt nạp ví ${topup.code}: +${vnd(credit)}${credit !== topup.amount ? ` (yêu cầu ${vnd(topup.amount)})` : ''}`,
    metadata: { userId: topup.userId, requested: topup.amount, credited: credit, source, note: opts.note ?? null },
    ip: opts.ip ?? null,
  });

  const [updated] = await db.select().from(walletTopups).where(eq(walletTopups.id, id)).limit(1);
  return { topup: updated, idempotent: false as const };
}

export async function rejectTopup(db: Db, id: string, opts: { actorId: string; reason: string; ip?: string | null }) {
  const reason = opts.reason?.trim();
  if (!reason || reason.length < 3) throw new ValidationError('Vui lòng nhập lý do từ chối', 'VALIDATION_FAILED');
  const [topup] = await db.select().from(walletTopups).where(eq(walletTopups.id, id)).limit(1);
  if (!topup) throw new NotFoundError('Không tìm thấy lệnh nạp');
  if (!OPEN_TOPUP_STATUSES.includes(topup.status)) {
    throw new ValidationError('Lệnh nạp đã được xử lý', 'VALIDATION_FAILED');
  }
  const now = new Date();
  try {
    await db.batch([
      db
        .update(walletTopups)
        .set({ status: 'REJECTED', rejectReason: reason, reviewedBy: opts.actorId, reviewedAt: now, updatedAt: now })
        .where(and(eq(walletTopups.id, id), inArray(walletTopups.status, OPEN_TOPUP_STATUSES))),
      notify(db, topup.userId, `Lệnh nạp ${topup.code} bị từ chối`, `Lý do: ${reason}`, 'wallet_topup', topup.id, now),
    ] as any);
  } catch (err) {
    mapWalletDbError(err);
  }
  await recordAuditLog(db, {
    actorId: opts.actorId,
    action: 'wallet.topup_rejected',
    resource: 'wallet_topups',
    resourceId: topup.id,
    summary: `Từ chối lệnh nạp ${topup.code} (${vnd(topup.amount)}): ${reason}`,
    ip: opts.ip ?? null,
  });
  return { success: true };
}

// ─── Spending: shop orders & grading fees ─────────────────────────────────────

export async function payOrderWithWallet(db: Db, userId: string, orderId: string) {
  const [order] = await db.select().from(orders).where(eq(orders.id, orderId)).limit(1);
  if (!order || order.userId !== userId) throw new NotFoundError('Không tìm thấy đơn hàng');
  if (order.paymentStatus === 'PAID') throw new ConflictError('Đơn hàng đã được thanh toán');
  if (order.status === 'CANCELLED' || order.status === 'RETURNED') {
    throw new ValidationError('Đơn hàng đã hủy, không thể thanh toán', 'VALIDATION_FAILED');
  }
  if (!order.total || order.total <= 0) throw new ValidationError('Tổng tiền đơn hàng không hợp lệ', 'VALIDATION_FAILED');

  const now = new Date();
  const nextStatus = order.status === 'PENDING' ? 'CONFIRMED' : order.status;
  try {
    await db.batch([
      batchGuard(
        db,
        'ORDER_CHANGED',
        sql`SELECT 1 FROM orders WHERE id = ${order.id} AND status = ${order.status} AND payment_status = ${order.paymentStatus}`,
      ),
      ...buildLedgerOps(db, {
        userId,
        type: 'SHOP_ORDER',
        amount: order.total,
        credit: false,
        refType: 'order',
        refId: order.id,
        description: `Thanh toán đơn hàng #${order.orderNumber}`,
        actorId: userId,
        now,
      }),
      db
        .update(orders)
        .set({ paymentStatus: 'PAID', paymentMethod: 'wallet', paidAt: now, paymentVerifiedAt: now, status: nextStatus })
        .where(eq(orders.id, order.id)),
      db.insert(orderEvents).values({
        id: createId(),
        orderId: order.id,
        eventType: 'payment_verified',
        fromStatus: order.status,
        toStatus: nextStatus,
        note: `Thanh toán bằng ví VCA ${vnd(order.total)}`,
        actorId: userId,
        createdAt: now,
      }),
      notify(db, userId, `Đã thanh toán đơn #${order.orderNumber}`, `Ví VCA đã trừ ${vnd(order.total)}.`, 'order', order.id, now),
    ] as any);
  } catch (err) {
    if (isGuardError(err, 'ORDER_CHANGED') || isGuardError(err, 'ORDER_NOT_PAYABLE')) {
      throw new ConflictError('Đơn hàng vừa được cập nhật. Vui lòng tải lại trang và thử lại.');
    }
    mapWalletDbError(err);
  }
  return { success: true, balance: await getWalletBalance(db, userId) };
}

export async function payGradingFeeWithWallet(db: Db, userId: string, submissionId: string) {
  const [sub] = await db.select().from(gradingSubmissions).where(eq(gradingSubmissions.id, submissionId)).limit(1);
  if (!sub || sub.userId !== userId) throw new NotFoundError('Không tìm thấy hồ sơ thẩm định');
  if (sub.feePaid) throw new ConflictError('Phí thẩm định đã được thanh toán');
  if (!sub.serviceFee || sub.serviceFee <= 0) {
    throw new ValidationError('Hồ sơ chưa được báo phí thẩm định', 'VALIDATION_FAILED');
  }
  if (sub.status === 'CANCELLED' || sub.status === 'REJECTED') {
    throw new ValidationError('Hồ sơ đã hủy/từ chối, không thể thanh toán', 'VALIDATION_FAILED');
  }

  const now = new Date();
  try {
    await db.batch([
      batchGuard(
        db,
        'GRADING_CHANGED',
        sql`SELECT 1 FROM grading_submissions WHERE id = ${sub.id} AND status = ${sub.status} AND fee_paid = 0`,
      ),
      ...buildLedgerOps(db, {
        userId,
        type: 'GRADING_FEE',
        amount: sub.serviceFee,
        credit: false,
        refType: 'grading_submission',
        refId: sub.id,
        description: `Phí thẩm định #${sub.submissionNo}`,
        actorId: userId,
        now,
      }),
      db.update(gradingSubmissions).set({ feePaid: true, feePaidAt: now, updatedAt: now }).where(eq(gradingSubmissions.id, sub.id)),
      db.insert(gradingEvents).values({
        id: createId(),
        submissionId: sub.id,
        eventType: 'fee_paid',
        payload: JSON.stringify({ provider: 'wallet', amount: sub.serviceFee }),
        actorId: userId,
        actorRole: 'user',
        createdAt: now,
      }),
      notify(
        db,
        userId,
        `Đã thanh toán phí thẩm định #${sub.submissionNo}`,
        `Ví VCA đã trừ ${vnd(sub.serviceFee)}.`,
        'grading_submission',
        sub.id,
        now,
      ),
    ] as any);
  } catch (err) {
    if (isGuardError(err, 'GRADING_CHANGED')) {
      throw new ConflictError('Hồ sơ vừa được cập nhật. Vui lòng tải lại trang và thử lại.');
    }
    mapWalletDbError(err);
  }
  return { success: true, balance: await getWalletBalance(db, userId) };
}
