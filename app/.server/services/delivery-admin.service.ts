/**
 * Admin management of card deliveries (Đơn giao thẻ): list, detail, manual create, edit,
 * any-status change, cancel (cards back to the collection + fee refund) and delete.
 *
 * Wallet rule: `delivery_requests.shipping_fee` always equals the amount currently charged to the
 * customer's wallet for this request. The customer-side cancel in mystery.service refunds exactly
 * `shipping_fee`, so keeping this invariant keeps both cancel paths consistent.
 */
import type { DrizzleD1Database } from 'drizzle-orm/d1';
import { createId } from '@paralleldrive/cuid2';
import { and, count, desc, eq, inArray, isNull, like, or, sql } from 'drizzle-orm';
import {
  auditLogs,
  DELIVERY_REQUEST_STATUSES,
  deliveryRequestItems,
  deliveryRequests,
  notifications,
  userMysteryCards,
  users,
} from '~/models';
import { batchGuard } from '../batch-guard';
import { ConflictError, NotFoundError, ValidationError } from '../errors';
import { recordAuditLog } from './audit-log.service';
import { buildLedgerOps, mapWalletDbError } from './wallet.service';

type Db = DrizzleD1Database<any>;
export type DeliveryStatus = (typeof DELIVERY_REQUEST_STATUSES)[number];

const vnd = (n: number) => `${n.toLocaleString('vi-VN')} ₫`;

export const DELIVERY_LABEL: Record<DeliveryStatus, string> = {
  PENDING: 'Chờ xử lý',
  CONFIRMED: 'Đã xác nhận',
  PACKING: 'Đang đóng gói',
  SHIPPED: 'Đang giao',
  DELIVERED: 'Đã giao',
  CANCELLED: 'Đã hủy',
};

type Actor = { id: string; email?: string | null; ip?: string | null };

function mapDbError(err: unknown): never {
  const msg = String((err as any)?.message ?? err ?? '') + String((err as any)?.cause?.message ?? '');
  if (msg.includes('CARD_NOT_DELIVERABLE'))
    throw new ConflictError('Có thẻ không còn trong bộ sưu tập của khách (đã nằm trong đơn giao khác).');
  mapWalletDbError(err);
}

function genRequestNo(now: Date) {
  const d = now.toISOString().slice(0, 10).replace(/-/g, '');
  const bytes = new Uint8Array(3);
  crypto.getRandomValues(bytes);
  const tail = Array.from(bytes, (b) => b.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase();
  return `VCA-GT-${d}-${tail}`;
}

const isStatus = (s: unknown): s is DeliveryStatus => (DELIVERY_REQUEST_STATUSES as readonly string[]).includes(String(s));

// ─── List / KPIs ───────────────────────────────────────────────────────────────

export async function listDeliveriesAdmin(db: Db, opts: { status?: string; q?: string; page?: number; size?: number }) {
  const size = Math.min(Math.max(opts.size ?? 20, 5), 100);
  const page = Math.max(opts.page ?? 1, 1);
  const conds: any[] = [];
  if (opts.status === 'processing') conds.push(inArray(deliveryRequests.status, ['CONFIRMED', 'PACKING']));
  else if (isStatus(opts.status)) conds.push(eq(deliveryRequests.status, opts.status));
  const q = opts.q?.trim();
  if (q) {
    const p = `%${q}%`;
    conds.push(
      or(
        like(deliveryRequests.requestNo, p),
        like(deliveryRequests.recipientName, p),
        like(deliveryRequests.recipientPhone, p),
        like(deliveryRequests.trackingCode, p),
        like(users.email, p),
        like(users.name, p),
      ),
    );
  }
  const where = conds.length ? and(...conds) : undefined;
  const [rows, [{ total }], statusRows] = await Promise.all([
    db
      .select({ req: deliveryRequests, userEmail: users.email, userName: users.name, userPhone: users.phone })
      .from(deliveryRequests)
      .innerJoin(users, eq(users.id, deliveryRequests.userId))
      .where(where)
      .orderBy(desc(deliveryRequests.createdAt))
      .limit(size)
      .offset((page - 1) * size),
    db.select({ total: count() }).from(deliveryRequests).innerJoin(users, eq(users.id, deliveryRequests.userId)).where(where),
    db
      .select({ status: deliveryRequests.status, n: count(), fee: sql<number>`coalesce(sum(${deliveryRequests.shippingFee}), 0)` })
      .from(deliveryRequests)
      .groupBy(deliveryRequests.status),
  ]);
  const ids = rows.map((r: any) => r.req.id);
  const items = ids.length ? await db.select().from(deliveryRequestItems).where(inArray(deliveryRequestItems.requestId, ids)) : [];
  const counts: Record<string, number> = {};
  let feeTotal = 0;
  for (const r of statusRows as any[]) {
    counts[r.status] = Number(r.n);
    if (r.status !== 'CANCELLED') feeTotal += Number(r.fee);
  }
  return {
    items: rows.map((r: any) => ({
      ...r.req,
      userEmail: r.userEmail as string,
      userName: r.userName as string,
      userPhone: r.userPhone as string,
      items: items.filter((i) => i.requestId === r.req.id),
    })),
    total: Number(total),
    page,
    size,
    counts,
    feeTotal,
  };
}

export async function getDeliveryAdmin(db: Db, id: string) {
  const [row] = await db
    .select({
      req: deliveryRequests,
      userEmail: users.email,
      userName: users.name,
      userPhone: users.phone,
      walletBalance: users.walletBalance,
    })
    .from(deliveryRequests)
    .innerJoin(users, eq(users.id, deliveryRequests.userId))
    .where(eq(deliveryRequests.id, id))
    .limit(1);
  if (!row) throw new NotFoundError('Không tìm thấy đơn giao thẻ');
  const [items, logs] = await Promise.all([
    db.select().from(deliveryRequestItems).where(eq(deliveryRequestItems.requestId, id)),
    db
      .select({ id: auditLogs.id, summary: auditLogs.summary, actorEmail: auditLogs.actorEmail, createdAt: auditLogs.createdAt })
      .from(auditLogs)
      .where(and(eq(auditLogs.resource, 'delivery_requests'), eq(auditLogs.resourceId, id)))
      .orderBy(desc(auditLogs.createdAt))
      .limit(50),
  ]);
  const r = row.req;
  const timeline = [
    ...logs.map((l) => ({ at: l.createdAt as Date, text: l.summary, by: l.actorEmail })),
    { at: r.createdAt as Date, text: 'Tạo yêu cầu giao thẻ', by: null as string | null },
  ];
  // Requests made before the audit trail existed: fall back to the stored timestamps.
  if (logs.length === 0) {
    if (r.shippedAt) timeline.push({ at: r.shippedAt, text: 'Bàn giao cho đơn vị vận chuyển', by: null });
    if (r.deliveredAt) timeline.push({ at: r.deliveredAt, text: 'Khách đã nhận hàng', by: null });
    if (r.cancelledAt)
      timeline.push({ at: r.cancelledAt, text: `Đã hủy${r.cancelledReason ? `: ${r.cancelledReason}` : ''}`, by: null });
  }
  timeline.sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime());
  return {
    ...r,
    userEmail: row.userEmail as string,
    userName: row.userName as string,
    userPhone: row.userPhone as string,
    walletBalance: Number(row.walletBalance ?? 0),
    items,
    timeline,
  };
}

// ─── Lookups for the create form ───────────────────────────────────────────────

export async function searchCustomers(db: Db, q: string) {
  const term = q.trim();
  const conds: any[] = [isNull(users.deletedAt)];
  if (term) {
    const p = `%${term}%`;
    conds.push(or(like(users.name, p), like(users.email, p), like(users.phone, p)));
  }
  return db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      phone: users.phone,
      walletBalance: users.walletBalance,
      address: users.detailedAddress,
    })
    .from(users)
    .where(and(...conds))
    .orderBy(desc(users.createdAt))
    .limit(10);
}

/** Cards in the customer's collection that are not in any delivery yet. */
export async function listDeliverableCards(db: Db, userId: string) {
  return db
    .select({
      id: userMysteryCards.id,
      cardName: userMysteryCards.cardName,
      cardRarity: userMysteryCards.cardRarity,
      cardImageUrl: userMysteryCards.cardImageUrl,
      createdAt: userMysteryCards.createdAt,
    })
    .from(userMysteryCards)
    .where(
      and(eq(userMysteryCards.userId, userId), eq(userMysteryCards.status, 'OWNED'), isNull(userMysteryCards.deliveryRequestId)),
    )
    .orderBy(desc(userMysteryCards.createdAt))
    .limit(200);
}

// ─── Validation (shared by create + edit) ──────────────────────────────────────

export interface DeliveryFields {
  recipientName: string;
  recipientPhone: string;
  address: string;
  province?: string | null;
  district?: string | null;
  ward?: string | null;
  carrier?: string | null;
  trackingCode?: string | null;
  shippingFee?: number | null;
  adminNote?: string | null;
  customerNote?: string | null;
}

export function validateDeliveryFields(input: Partial<DeliveryFields>) {
  const errors: Record<string, string> = {};
  if (!input.recipientName?.trim()) errors.recipientName = 'Nhập tên người nhận';
  const phone = input.recipientPhone?.trim() ?? '';
  if (!phone) errors.recipientPhone = 'Nhập số điện thoại người nhận';
  else if (!/^[0-9+\s.-]{8,15}$/.test(phone)) errors.recipientPhone = 'Số điện thoại gồm 8–15 chữ số, ví dụ 0901234567';
  if (!input.address?.trim()) errors.address = 'Nhập địa chỉ nhận hàng (số nhà, đường)';
  const fee = Number(input.shippingFee ?? 0);
  if (!Number.isInteger(fee) || fee < 0) errors.shippingFee = 'Phí giao là số tiền không âm';
  else if (fee > 10_000_000) errors.shippingFee = 'Phí giao tối đa 10.000.000 ₫';
  return errors;
}

const clean = (v: string | null | undefined) => v?.trim() || null;

// ─── Create ────────────────────────────────────────────────────────────────────

export async function adminCreateDelivery(
  db: Db,
  actor: Actor,
  input: DeliveryFields & { userId: string; cardIds: string[]; status?: DeliveryStatus },
) {
  const errors = validateDeliveryFields(input);
  const cardIds = [...new Set(input.cardIds ?? [])];
  if (!input.userId) errors.userId = 'Chọn khách hàng';
  if (cardIds.length === 0) errors.cardIds = 'Chọn ít nhất 1 thẻ để giao';
  if (cardIds.length > 50) errors.cardIds = 'Tối đa 50 thẻ mỗi đơn';
  if (Object.keys(errors).length) return { errors };

  const [customer] = await db.select({ id: users.id, email: users.email }).from(users).where(eq(users.id, input.userId)).limit(1);
  if (!customer) return { errors: { userId: 'Không tìm thấy khách hàng' } };

  const owned = await db
    .select()
    .from(userMysteryCards)
    .where(and(eq(userMysteryCards.userId, input.userId), inArray(userMysteryCards.id, cardIds)));
  if (owned.length !== cardIds.length) return { errors: { cardIds: 'Có thẻ không thuộc bộ sưu tập của khách này' } };
  const busy = owned.filter((c) => c.status !== 'OWNED' || c.deliveryRequestId);
  if (busy.length) return { errors: { cardIds: `Thẻ "${busy[0].cardName}" đã nằm trong một đơn giao khác` } };

  const status: DeliveryStatus = input.status && input.status !== 'CANCELLED' ? input.status : 'CONFIRMED';
  const fee = Number(input.shippingFee ?? 0);
  const now = new Date();
  const id = createId();
  const requestNo = genRequestNo(now);
  const ops: any[] = [
    db.insert(deliveryRequests).values({
      id,
      requestNo,
      userId: input.userId,
      recipientName: input.recipientName.trim(),
      recipientPhone: input.recipientPhone.trim(),
      address: input.address.trim(),
      province: clean(input.province),
      district: clean(input.district),
      ward: clean(input.ward),
      customerNote: clean(input.customerNote),
      carrier: clean(input.carrier),
      trackingCode: clean(input.trackingCode),
      adminNote: clean(input.adminNote),
      shippingFee: fee,
      status,
      handledBy: actor.id,
      shippedAt: status === 'SHIPPED' || status === 'DELIVERED' ? now : null,
      deliveredAt: status === 'DELIVERED' ? now : null,
      createdAt: now,
    }),
    ...owned.map((c) =>
      db.insert(deliveryRequestItems).values({
        id: createId(),
        requestId: id,
        userCardId: c.id,
        cardName: c.cardName,
        cardRarity: c.cardRarity,
        cardImageUrl: c.cardImageUrl,
        createdAt: now,
      }),
    ),
    db
      .update(userMysteryCards)
      .set({ status: status === 'DELIVERED' ? 'DELIVERED' : 'IN_DELIVERY', deliveryRequestId: id, updatedAt: now })
      .where(
        and(eq(userMysteryCards.userId, input.userId), inArray(userMysteryCards.id, cardIds), eq(userMysteryCards.status, 'OWNED')),
      ),
    db.insert(notifications).values({
      id: createId(),
      userId: input.userId,
      type: 'delivery',
      refType: 'delivery_request',
      refId: id,
      title: `Đơn giao thẻ ${requestNo} đã được tạo`,
      body: `Shop đã tạo đơn giao ${owned.length} thẻ cho bạn${fee > 0 ? `, phí giao ${vnd(fee)} trừ vào ví` : ''}.`,
      createdAt: now,
    }),
  ];
  if (fee > 0) {
    ops.push(
      ...buildLedgerOps(db, {
        userId: input.userId,
        type: 'DELIVERY_FEE',
        amount: fee,
        credit: false,
        refType: 'delivery_request',
        refId: id,
        description: `Phí giao ${owned.length} thẻ — ${requestNo}`,
        actorId: actor.id,
        now,
      }),
    );
  }
  try {
    await db.batch(ops as any);
  } catch (err) {
    const msg = String((err as any)?.message ?? '') + String((err as any)?.cause?.message ?? '');
    if (msg.includes('INSUFFICIENT_WALLET_BALANCE'))
      return { errors: { shippingFee: 'Ví khách không đủ tiền để trừ phí giao. Giảm phí hoặc nhập 0 ₫.' } };
    mapDbError(err);
  }
  await recordAuditLog(db, {
    actorId: actor.id,
    actorEmail: actor.email ?? null,
    action: 'delivery.admin_create',
    resource: 'delivery_requests',
    resourceId: id,
    summary: `Tạo đơn giao ${requestNo} cho ${customer.email}: ${owned.length} thẻ, phí ${vnd(fee)}, trạng thái ${DELIVERY_LABEL[status]}`,
    metadata: { cardIds, fee, status },
    ip: actor.ip ?? null,
  });
  return { id, requestNo };
}

// ─── Edit ──────────────────────────────────────────────────────────────────────

/** Edit contact / shipping info. A fee change charges or refunds the difference on the wallet. */
export async function adminEditDelivery(db: Db, actor: Actor, id: string, input: DeliveryFields) {
  const errors = validateDeliveryFields(input);
  if (Object.keys(errors).length) return { errors };
  const [req] = await db.select().from(deliveryRequests).where(eq(deliveryRequests.id, id)).limit(1);
  if (!req) throw new NotFoundError('Không tìm thấy đơn giao thẻ');
  const fee = Number(input.shippingFee ?? 0);
  if (req.status === 'CANCELLED' && fee !== req.shippingFee) {
    return { errors: { shippingFee: 'Đơn đã hủy và đã hoàn phí, không đổi được phí giao' } };
  }
  const now = new Date();
  const diff = fee - req.shippingFee;
  const ops: any[] = [
    db
      .update(deliveryRequests)
      .set({
        recipientName: input.recipientName.trim(),
        recipientPhone: input.recipientPhone.trim(),
        address: input.address.trim(),
        province: clean(input.province),
        district: clean(input.district),
        ward: clean(input.ward),
        carrier: clean(input.carrier),
        trackingCode: clean(input.trackingCode),
        adminNote: clean(input.adminNote),
        shippingFee: fee,
        updatedAt: now,
      })
      .where(eq(deliveryRequests.id, id)),
  ];
  if (diff !== 0) {
    ops.push(
      ...buildLedgerOps(db, {
        userId: req.userId,
        type: 'ADJUSTMENT',
        amount: Math.abs(diff),
        credit: diff < 0,
        refType: 'delivery_fee_change',
        refId: createId(),
        description: `${diff > 0 ? 'Thu thêm' : 'Hoàn bớt'} phí giao — ${req.requestNo} (${vnd(req.shippingFee)} → ${vnd(fee)})`,
        actorId: actor.id,
        now,
      }),
    );
  }
  try {
    await db.batch(ops as any);
  } catch (err) {
    const msg = String((err as any)?.message ?? '') + String((err as any)?.cause?.message ?? '');
    if (msg.includes('INSUFFICIENT_WALLET_BALANCE'))
      return { errors: { shippingFee: 'Ví khách không đủ tiền để thu thêm phí giao' } };
    mapDbError(err);
  }
  const changed = (
    [
      ['recipientName', 'người nhận'],
      ['recipientPhone', 'SĐT'],
      ['address', 'địa chỉ'],
      ['carrier', 'đơn vị vận chuyển'],
      ['trackingCode', 'mã vận đơn'],
      ['adminNote', 'ghi chú'],
    ] as const
  )
    .filter(([k]) => (clean((input as any)[k]) ?? '') !== ((req as any)[k] ?? ''))
    .map(([, l]) => l as string);
  if (diff !== 0) changed.push(`phí giao ${vnd(req.shippingFee)} → ${vnd(fee)}`);
  await recordAuditLog(db, {
    actorId: actor.id,
    actorEmail: actor.email ?? null,
    action: 'delivery.admin_edit',
    resource: 'delivery_requests',
    resourceId: id,
    summary: `Sửa đơn ${req.requestNo}${changed.length ? `: ${changed.join(', ')}` : ' (không đổi gì)'}`,
    ip: actor.ip ?? null,
  });
  return { id };
}

// ─── Status change (any → any, except reopening a cancelled request) ───────────

export async function adminSetDeliveryStatus(
  db: Db,
  actor: Actor,
  id: string,
  input: { status: DeliveryStatus; reason?: string | null; trackingCode?: string | null; carrier?: string | null },
) {
  if (!isStatus(input.status)) throw new ValidationError('Trạng thái không hợp lệ', 'VALIDATION_FAILED');
  const [req] = await db.select().from(deliveryRequests).where(eq(deliveryRequests.id, id)).limit(1);
  if (!req) throw new NotFoundError('Không tìm thấy đơn giao thẻ');
  if (req.status === input.status) return { unchanged: true };
  if (req.status === 'CANCELLED') {
    throw new ValidationError(
      'Đơn đã hủy (thẻ đã trả về bộ sưu tập, phí đã hoàn) nên không mở lại được. Hãy tạo đơn mới.',
      'VALIDATION_FAILED',
    );
  }
  if (input.status === 'CANCELLED') {
    return adminCancelDelivery(db, actor, id, input.reason ?? '');
  }
  const tracking = input.trackingCode?.trim() || req.trackingCode;
  if (input.status === 'SHIPPED' && !tracking) {
    throw new ValidationError('Nhập mã vận đơn trước khi chuyển sang "Đang giao"', 'VALIDATION_FAILED');
  }
  const now = new Date();
  const ops: any[] = [
    db
      .update(deliveryRequests)
      .set({
        status: input.status,
        carrier: input.carrier?.trim() || req.carrier,
        trackingCode: tracking,
        handledBy: actor.id,
        shippedAt: input.status === 'SHIPPED' || input.status === 'DELIVERED' ? (req.shippedAt ?? now) : req.shippedAt,
        deliveredAt: input.status === 'DELIVERED' ? now : null,
        updatedAt: now,
      })
      .where(and(eq(deliveryRequests.id, id), eq(deliveryRequests.status, req.status))),
    db
      .update(userMysteryCards)
      .set({ status: input.status === 'DELIVERED' ? 'DELIVERED' : 'IN_DELIVERY', updatedAt: now })
      .where(eq(userMysteryCards.deliveryRequestId, id)),
    db.insert(notifications).values({
      id: createId(),
      userId: req.userId,
      type: 'delivery',
      refType: 'delivery_request',
      refId: req.id,
      title: `Đơn giao thẻ ${req.requestNo}: ${DELIVERY_LABEL[input.status].toLowerCase()}`,
      body:
        input.status === 'SHIPPED'
          ? `Mã vận đơn: ${tracking}${input.carrier || req.carrier ? ` (${input.carrier || req.carrier})` : ''}`
          : `Trạng thái mới: ${DELIVERY_LABEL[input.status]}.`,
      createdAt: now,
    }),
  ];
  await db.batch(ops as any);
  await recordAuditLog(db, {
    actorId: actor.id,
    actorEmail: actor.email ?? null,
    action: 'mystery.delivery_status',
    resource: 'delivery_requests',
    resourceId: id,
    summary: `Đơn ${req.requestNo}: ${DELIVERY_LABEL[req.status]} → ${DELIVERY_LABEL[input.status]}${input.status === 'SHIPPED' ? ` (vận đơn ${tracking})` : ''}`,
    ip: actor.ip ?? null,
  });
  return { id };
}

// ─── Cancel / delete ───────────────────────────────────────────────────────────

/**
 * Same effect as mystery.service's cancel: request → CANCELLED, its cards back to OWNED,
 * shipping fee refunded to the wallet, customer notified. Also works for a delivered request
 * (parcel returned): those cards come back to the collection too.
 */
export async function adminCancelDelivery(db: Db, actor: Actor, id: string, reasonRaw: string) {
  const reason = reasonRaw?.trim();
  if (!reason || reason.length < 3) throw new ValidationError('Nhập lý do hủy (tối thiểu 3 ký tự)', 'VALIDATION_FAILED');
  const [req] = await db.select().from(deliveryRequests).where(eq(deliveryRequests.id, id)).limit(1);
  if (!req) throw new NotFoundError('Không tìm thấy đơn giao thẻ');
  if (req.status === 'CANCELLED') return { unchanged: true };
  const now = new Date();
  const ops: any[] = [
    batchGuard(db, 'DELIVERY_CHANGED', sql`SELECT 1 FROM delivery_requests WHERE id = ${id} AND status = ${req.status}`),
    db
      .update(deliveryRequests)
      .set({ status: 'CANCELLED', cancelledReason: reason, cancelledAt: now, handledBy: actor.id, updatedAt: now })
      .where(and(eq(deliveryRequests.id, id), eq(deliveryRequests.status, req.status))),
    db
      .update(userMysteryCards)
      .set({ status: 'OWNED', deliveryRequestId: null, updatedAt: now })
      .where(eq(userMysteryCards.deliveryRequestId, id)),
    db.insert(notifications).values({
      id: createId(),
      userId: req.userId,
      type: 'delivery',
      refType: 'delivery_request',
      refId: req.id,
      title: `Yêu cầu giao thẻ ${req.requestNo} đã bị hủy`,
      body: `Lý do: ${reason}. Thẻ đã trở lại bộ sưu tập${req.shippingFee > 0 ? `, phí ${vnd(req.shippingFee)} đã hoàn vào ví` : ''}.`,
      createdAt: now,
    }),
  ];
  if (req.shippingFee > 0) {
    ops.push(
      ...buildLedgerOps(db, {
        userId: req.userId,
        type: 'REFUND',
        amount: req.shippingFee,
        credit: true,
        refType: 'delivery_request',
        refId: req.id,
        description: `Hoàn phí giao thẻ — ${req.requestNo} (đã hủy)`,
        actorId: actor.id,
        now,
      }),
    );
  }
  try {
    await db.batch(ops as any);
  } catch (err) {
    mapDbError(err);
  }
  await recordAuditLog(db, {
    actorId: actor.id,
    actorEmail: actor.email ?? null,
    action: 'mystery.delivery_status',
    resource: 'delivery_requests',
    resourceId: id,
    summary: `Hủy đơn ${req.requestNo} (${DELIVERY_LABEL[req.status]} → Đã hủy): ${reason}${req.shippingFee > 0 ? `. Hoàn ${vnd(req.shippingFee)} vào ví` : ''}`,
    metadata: { reason },
    ip: actor.ip ?? null,
  });
  return { id };
}

/** Permanent delete. Only cancelled requests (cards and fee already returned) can be deleted. */
export async function adminDeleteDelivery(db: Db, actor: Actor, id: string) {
  const [req] = await db.select().from(deliveryRequests).where(eq(deliveryRequests.id, id)).limit(1);
  if (!req) throw new NotFoundError('Không tìm thấy đơn giao thẻ');
  if (req.status !== 'CANCELLED') {
    throw new ValidationError('Chỉ xóa được đơn đã hủy. Hãy hủy đơn trước để trả thẻ và hoàn phí cho khách.', 'VALIDATION_FAILED');
  }
  await db.batch([
    db.update(userMysteryCards).set({ deliveryRequestId: null }).where(eq(userMysteryCards.deliveryRequestId, id)),
    db.delete(deliveryRequestItems).where(eq(deliveryRequestItems.requestId, id)),
    db.delete(deliveryRequests).where(eq(deliveryRequests.id, id)),
  ] as any);
  await recordAuditLog(db, {
    actorId: actor.id,
    actorEmail: actor.email ?? null,
    action: 'delivery.admin_delete',
    resource: 'delivery_requests',
    resourceId: id,
    summary: `Xóa vĩnh viễn đơn giao đã hủy ${req.requestNo}`,
    ip: actor.ip ?? null,
  });
  return { id };
}
