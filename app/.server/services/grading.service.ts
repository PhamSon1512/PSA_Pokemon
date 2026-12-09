import type { ListOptions } from './_pagination';
import type { SubmissionDraft } from '~/components/admin/grading/grading-status';
import type { DrizzleD1Database } from 'drizzle-orm/d1';
import { createId } from '@paralleldrive/cuid2';
import { and, asc, desc, eq, inArray, isNull, like, lt, notInArray, or, sql } from 'drizzle-orm';
import {
  GRADING_CLOSED,
  gradingStatusLabel,
  MAX_ITEMS,
  normalizePhone,
  noteRequiredFor,
  validateSubmissionDraft,
} from '~/components/admin/grading/grading-status';
import { cards, gradingEvents, gradingItems, gradingSubmissions, notifications, users } from '~/models';
import { AuthorizationError, ConflictError, NotFoundError, ValidationError } from '../errors';
import { generateUniqueCertNumber } from '../utils/cert';
import { clampLimit, cursorCondition, toPage } from './_pagination';
import { getAutoloadSettings } from './settings.service';

export type GradingStatus =
  | 'DRAFT'
  | 'SUBMITTED'
  | 'AWAITING_CARDS'
  | 'RECEIVED'
  | 'IN_REVIEW'
  | 'GRADED'
  | 'CERTIFIED'
  | 'RETURNING'
  | 'COMPLETED'
  | 'REJECTED'
  | 'CANCELLED'
  | 'NEEDS_INFO';

async function generateSubmissionNo(db: DrizzleD1Database<any>, attempt = 0): Promise<string> {
  if (attempt > 5) throw new ConflictError('Không thể tạo mã hồ sơ thẩm định');
  const date = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const buf = new Uint16Array(1);
  crypto.getRandomValues(buf);
  const rand = String(buf[0] % 10000).padStart(4, '0');
  const candidate = `CV-GRD-${date}-${rand}`;
  const [existing] = await db
    .select({ id: gradingSubmissions.id })
    .from(gradingSubmissions)
    .where(eq(gradingSubmissions.submissionNo, candidate))
    .limit(1);
  if (existing) return generateSubmissionNo(db, attempt + 1);
  return candidate;
}

export async function createGradingSubmission(
  db: DrizzleD1Database<any>,
  userId: string,
  input: {
    contactName: string;
    contactPhone: string;
    contactEmail?: string;
    shippingAddress: string;
    shippingProvince?: string;
    shippingDistrict?: string;
    shippingWard?: string;
    customerNote?: string;
    items?: {
      cardName: string;
      setName: string;
      cardNumber?: string;
      language?: string;
      year?: string;
      rarity?: string;
      conditionNotes?: string;
      frontImageKey?: string;
      backImageKey?: string;
    }[];
  },
) {
  const id = createId();
  const submissionNo = await generateSubmissionNo(db);
  const now = new Date();

  const ops: any[] = [
    db.insert(gradingSubmissions).values({
      id,
      submissionNo,
      userId,
      contactName: input.contactName,
      contactPhone: input.contactPhone,
      contactEmail: input.contactEmail ?? null,
      shippingAddress: input.shippingAddress,
      shippingProvince: input.shippingProvince ?? '',
      shippingDistrict: input.shippingDistrict ?? '',
      shippingWard: input.shippingWard ?? '',
      customerNote: input.customerNote ?? null,
      status: input.items && input.items.length > 0 ? 'SUBMITTED' : 'DRAFT',
      submittedAt: input.items && input.items.length > 0 ? now : null,
      createdBy: userId,
      createdAt: now,
    }),
  ];

  if (input.items && input.items.length > 0) {
    input.items.forEach((item, idx) => {
      ops.push(
        db.insert(gradingItems).values({
          id: createId(),
          submissionId: id,
          cardName: item.cardName,
          setName: item.setName,
          cardNumber: item.cardNumber ?? null,
          language: item.language ?? 'Japanese',
          year: item.year ?? null,
          rarity: item.rarity ?? null,
          conditionNotes: item.conditionNotes ?? null,
          frontImageKey: item.frontImageKey ?? null,
          backImageKey: item.backImageKey ?? null,
          sortOrder: idx,
          createdAt: now,
        }),
      );
    });
    ops.push(
      db.insert(gradingEvents).values({
        id: createId(),
        submissionId: id,
        eventType: 'submitted',
        actorId: userId,
        actorRole: 'user',
        createdAt: now,
      }),
    );
  }

  await db.batch(ops as any);
  return getSubmissionDetail(db, id, userId, true);
}

export async function listUserSubmissions(db: DrizzleD1Database<any>, userId: string) {
  const rows = await db
    .select()
    .from(gradingSubmissions)
    .where(and(eq(gradingSubmissions.userId, userId), isNull(gradingSubmissions.deletedAt)))
    .orderBy(desc(gradingSubmissions.createdAt));

  if (rows.length === 0) return [];
  const counts = await db
    .select({
      submissionId: gradingItems.submissionId,
      count: sql<number>`count(*)`.mapWith(Number),
    })
    .from(gradingItems)
    .groupBy(gradingItems.submissionId);
  const countMap = new Map(counts.map((c) => [c.submissionId, c.count]));

  return rows.map((r) => ({ ...r, itemCount: countMap.get(r.id) ?? 0 }));
}

export async function listAdminSubmissions(
  db: DrizzleD1Database<any>,
  opts: ListOptions & { status?: string; search?: string } = {},
) {
  const limit = clampLimit(opts.limit);
  const conditions: any[] = [isNull(gradingSubmissions.deletedAt)];
  if (opts.status && opts.status !== 'all') {
    conditions.push(eq(gradingSubmissions.status, opts.status as GradingStatus));
  }
  if (opts.search?.trim()) {
    const p = `%${opts.search.trim()}%`;
    conditions.push(
      or(
        like(gradingSubmissions.submissionNo, p),
        like(gradingSubmissions.contactName, p),
        like(gradingSubmissions.contactPhone, p),
      ),
    );
  }
  const cursor = cursorCondition(gradingSubmissions.createdAt, gradingSubmissions.id, opts.cursor);
  if (cursor) conditions.push(cursor);

  const rows = await db
    .select()
    .from(gradingSubmissions)
    .where(and(...conditions))
    .orderBy(desc(gradingSubmissions.createdAt), desc(gradingSubmissions.id))
    .limit(limit + 1);

  const page = toPage(rows, limit);
  const counts = await db
    .select({
      submissionId: gradingItems.submissionId,
      count: sql<number>`count(*)`.mapWith(Number),
    })
    .from(gradingItems)
    .groupBy(gradingItems.submissionId);
  const countMap = new Map(counts.map((c) => [c.submissionId, c.count]));

  return {
    items: page.items.map((r) => ({ ...r, itemCount: countMap.get(r.id) ?? 0 })),
    nextCursor: page.nextCursor,
  };
}

export async function getSubmissionDetail(db: DrizzleD1Database<any>, id: string, actorId?: string, isAdmin = false) {
  const [sub] = await db
    .select()
    .from(gradingSubmissions)
    .where(and(eq(gradingSubmissions.id, id), isNull(gradingSubmissions.deletedAt)))
    .limit(1);
  if (!sub) return null;
  if (!isAdmin && actorId && sub.userId !== actorId) {
    throw new AuthorizationError('Bạn không có quyền truy cập hồ sơ thẩm định này', 'FORBIDDEN');
  }

  const [items, events] = await Promise.all([
    db.select().from(gradingItems).where(eq(gradingItems.submissionId, id)).orderBy(gradingItems.sortOrder),
    db.select().from(gradingEvents).where(eq(gradingEvents.submissionId, id)).orderBy(desc(gradingEvents.createdAt)),
  ]);

  return { ...sub, items, events };
}

export async function addGradingItem(
  db: DrizzleD1Database<any>,
  submissionId: string,
  userId: string,
  item: {
    cardName: string;
    setName: string;
    cardNumber?: string;
    language?: string;
    year?: string;
    rarity?: string;
    conditionNotes?: string;
    frontImageKey?: string;
    backImageKey?: string;
  },
) {
  const detail = await getSubmissionDetail(db, submissionId, userId, false);
  if (!detail) throw new NotFoundError('Không tìm thấy hồ sơ');
  if (detail.status !== 'DRAFT') {
    throw new ValidationError('Chỉ có thể thêm thẻ khi hồ sơ đang ở trạng thái Nháp', 'VALIDATION_FAILED');
  }
  if (detail.items.length >= 20) {
    throw new ValidationError('Mỗi hồ sơ tối đa 20 thẻ', 'VALIDATION_FAILED');
  }

  const [created] = await db
    .insert(gradingItems)
    .values({
      id: createId(),
      submissionId,
      cardName: item.cardName,
      setName: item.setName,
      cardNumber: item.cardNumber ?? null,
      language: item.language ?? 'Japanese',
      year: item.year ?? null,
      rarity: item.rarity ?? null,
      conditionNotes: item.conditionNotes ?? null,
      frontImageKey: item.frontImageKey ?? null,
      backImageKey: item.backImageKey ?? null,
      sortOrder: detail.items.length,
      createdAt: new Date(),
    })
    .returning();
  return created;
}

export async function submitGradingSubmission(db: DrizzleD1Database<any>, id: string, userId: string) {
  const detail = await getSubmissionDetail(db, id, userId, false);
  if (!detail) throw new NotFoundError('Không tìm thấy hồ sơ');
  if (detail.status !== 'DRAFT') {
    throw new ValidationError('Hồ sơ đã được gửi trước đó', 'VALIDATION_FAILED');
  }
  if (detail.items.length === 0) {
    throw new ValidationError('Hồ sơ phải có ít nhất 1 thẻ trước khi gửi', 'VALIDATION_FAILED');
  }

  const now = new Date();
  await db.batch([
    db
      .update(gradingSubmissions)
      .set({ status: 'SUBMITTED', submittedAt: now, updatedAt: now, updatedBy: userId })
      .where(eq(gradingSubmissions.id, id)),
    db.insert(gradingEvents).values({
      id: createId(),
      submissionId: id,
      eventType: 'submitted',
      actorId: userId,
      actorRole: 'user',
      createdAt: now,
    }),
  ] as any);

  return getSubmissionDetail(db, id, userId, true);
}

export async function cancelGradingSubmission(db: DrizzleD1Database<any>, id: string, userId: string) {
  const detail = await getSubmissionDetail(db, id, userId, false);
  if (!detail) throw new NotFoundError('Không tìm thấy hồ sơ');
  if (!['DRAFT', 'SUBMITTED'].includes(detail.status)) {
    throw new ValidationError('Không thể hủy hồ sơ ở trạng thái hiện tại', 'VALIDATION_FAILED');
  }

  const now = new Date();
  await db.batch([
    db
      .update(gradingSubmissions)
      .set({ status: 'CANCELLED', updatedAt: now, updatedBy: userId })
      .where(eq(gradingSubmissions.id, id)),
    db.insert(gradingEvents).values({
      id: createId(),
      submissionId: id,
      eventType: 'cancelled',
      actorId: userId,
      actorRole: 'user',
      createdAt: now,
    }),
  ] as any);

  return getSubmissionDetail(db, id, userId, true);
}

export async function updateGradingStatus(
  db: DrizzleD1Database<any>,
  id: string,
  toStatus: GradingStatus,
  adminId: string,
  opts: { trackingCode?: string; rejectReason?: string; note?: string } = {},
) {
  const detail = await getSubmissionDetail(db, id, adminId, true);
  if (!detail) throw new NotFoundError('Không tìm thấy hồ sơ thẩm định');

  const now = new Date();
  const patch: Record<string, any> = {
    status: toStatus,
    updatedAt: now,
    updatedBy: adminId,
  };

  if (toStatus === 'NEEDS_INFO') {
    patch.prevStatus = detail.status;
  } else if (detail.status === 'NEEDS_INFO' && detail.prevStatus && toStatus === detail.prevStatus) {
    patch.prevStatus = null;
  }

  if (toStatus === 'RECEIVED') {
    patch.receivedAt = now;
    if (opts.trackingCode) patch.trackingCode = opts.trackingCode;
    const settings = await getAutoloadSettings(db as any);
    const slaDays = parseInt(settings['grading.sla_days'] ?? '7', 10) || 7;
    patch.slaDeadline = new Date(now.getTime() + slaDays * 24 * 60 * 60 * 1000);
  }
  if (toStatus === 'RETURNING' && opts.trackingCode) {
    patch.trackingCode = opts.trackingCode;
  }
  if (toStatus === 'COMPLETED') {
    patch.completedAt = now;
  }
  if (toStatus === 'REJECTED') {
    if (!opts.rejectReason?.trim()) {
      throw new ValidationError('Vui lòng nhập lý do từ chối', 'VALIDATION_FAILED');
    }
    patch.rejectReason = opts.rejectReason.trim();
  }

  await db.batch([
    db.update(gradingSubmissions).set(patch).where(eq(gradingSubmissions.id, id)),
    db.insert(gradingEvents).values({
      id: createId(),
      submissionId: id,
      eventType: toStatus.toLowerCase(),
      payload: JSON.stringify({ note: opts.note, trackingCode: opts.trackingCode, rejectReason: opts.rejectReason }),
      actorId: adminId,
      actorRole: 'admin',
      createdAt: now,
    }),
    db.insert(notifications).values({
      id: createId(),
      userId: detail.userId,
      type: 'grading',
      refType: 'grading_submission',
      refId: id,
      title: `Hồ sơ thẩm định #${detail.submissionNo}: ${gradingStatusLabel(toStatus)}`,
      body: opts.note || `Trạng thái hồ sơ đã chuyển sang “${gradingStatusLabel(toStatus)}”.`,
      createdAt: now,
    }),
  ] as any);

  return getSubmissionDetail(db, id, adminId, true);
}

export async function setGradingFee(
  db: DrizzleD1Database<any>,
  id: string,
  adminId: string,
  serviceFee: number,
  feePaid?: boolean,
) {
  const detail = await getSubmissionDetail(db, id, adminId, true);
  if (!detail) throw new NotFoundError('Không tìm thấy hồ sơ');
  const now = new Date();
  await db.batch([
    db
      .update(gradingSubmissions)
      .set({
        serviceFee,
        ...(typeof feePaid === 'boolean' ? { feePaid, feePaidAt: feePaid ? now : null } : {}),
        updatedAt: now,
        updatedBy: adminId,
      })
      .where(eq(gradingSubmissions.id, id)),
    db.insert(gradingEvents).values({
      id: createId(),
      submissionId: id,
      eventType: 'fee_set',
      payload: JSON.stringify({ serviceFee, feePaid }),
      actorId: adminId,
      actorRole: 'admin',
      createdAt: now,
    }),
  ] as any);
  return getSubmissionDetail(db, id, adminId, true);
}

export async function setGradingItemGrade(db: DrizzleD1Database<any>, submissionId: string, itemId: string, itemGrade: string) {
  const [updated] = await db
    .update(gradingItems)
    .set({ itemGrade })
    .where(and(eq(gradingItems.id, itemId), eq(gradingItems.submissionId, submissionId)))
    .returning();
  if (!updated) throw new NotFoundError('Không tìm thấy thẻ trong hồ sơ');
  return updated;
}

export async function certifyGradingSubmission(db: DrizzleD1Database<any>, id: string, adminId: string) {
  const detail = await getSubmissionDetail(db, id, adminId, true);
  if (!detail) throw new NotFoundError('Không tìm thấy hồ sơ');
  if (detail.items.length === 0) {
    throw new ValidationError('Hồ sơ không có thẻ nào để cấp chứng nhận', 'VALIDATION_FAILED');
  }
  const ungraded = detail.items.filter((i: any) => !i.itemGrade);
  if (ungraded.length > 0) {
    throw new ValidationError(`Còn ${ungraded.length} thẻ chưa được chấm điểm`, 'VALIDATION_FAILED');
  }

  const now = new Date();
  const batchOps: any[] = [];

  for (const [idx, item] of detail.items.entries()) {
    if (item.certNumber && item.cardRecordId) continue;
    const certNumber = await generateUniqueCertNumber(db, detail.submissionNo, idx);
    const cardId = createId();
    batchOps.push(
      db.insert(cards).values({
        id: cardId,
        certNumber,
        cardName: item.cardName,
        brandTitle: item.setName,
        itemGrade: item.itemGrade,
        cardNumber: item.cardNumber ?? null,
        category: item.rarity ?? 'TCG CARDS',
        year: item.year ?? null,
        frontImage: item.frontImageKey ?? null,
        backImage: item.backImageKey ?? null,
        status: 'ACTIVE',
        createdBy: adminId,
        createdAt: now,
      }),
      db.update(gradingItems).set({ certNumber, cardRecordId: cardId }).where(eq(gradingItems.id, item.id)),
    );
  }

  batchOps.push(
    db
      .update(gradingSubmissions)
      .set({ status: 'CERTIFIED', updatedAt: now, updatedBy: adminId })
      .where(eq(gradingSubmissions.id, id)),
    db.insert(gradingEvents).values({
      id: createId(),
      submissionId: id,
      eventType: 'certified',
      actorId: adminId,
      actorRole: 'admin',
      createdAt: now,
    }),
    db.insert(notifications).values({
      id: createId(),
      userId: detail.userId,
      type: 'grading',
      refType: 'grading_submission',
      refId: id,
      title: `Hồ sơ #${detail.submissionNo} đã được cấp chứng nhận!`,
      body: 'Bạn có thể tra cứu mã chứng nhận công khai ngay bây giờ.',
      createdAt: now,
    }),
  );

  await db.batch(batchOps as any);
  return getSubmissionDetail(db, id, adminId, true);
}

/* ═════════════════════════ Admin back-office (list / create / edit / status / delete) ═════════════════════════ */

export type AdminGradingListFilters = {
  status?: string;
  search?: string;
  sla?: 'overdue' | '';
  fee?: 'paid' | 'unpaid' | '';
  page?: number;
  pageSize?: number;
};

/** Page-number list for the admin table (total + page), newest first. */
export async function listAdminSubmissionsPaged(db: DrizzleD1Database<any>, f: AdminGradingListFilters = {}) {
  const pageSize = Math.min(Math.max(Math.floor(f.pageSize || 20), 1), 100);
  const page = Math.max(Math.floor(f.page || 1), 1);
  const conditions: any[] = [isNull(gradingSubmissions.deletedAt)];
  if (f.status && f.status !== 'all') conditions.push(eq(gradingSubmissions.status, f.status as GradingStatus));
  if (f.search?.trim()) {
    const p = `%${f.search.trim()}%`;
    conditions.push(
      or(
        like(gradingSubmissions.submissionNo, p),
        like(gradingSubmissions.contactName, p),
        like(gradingSubmissions.contactPhone, p),
        like(gradingSubmissions.contactEmail, p),
      ),
    );
  }
  if (f.sla === 'overdue') {
    conditions.push(lt(gradingSubmissions.slaDeadline, new Date()));
    conditions.push(notInArray(gradingSubmissions.status, GRADING_CLOSED as GradingStatus[]));
  }
  if (f.fee === 'paid') conditions.push(eq(gradingSubmissions.feePaid, true));
  if (f.fee === 'unpaid') conditions.push(eq(gradingSubmissions.feePaid, false));

  const where = and(...conditions);
  const [totalRows, rows] = await Promise.all([
    db
      .select({ total: sql<number>`count(*)`.mapWith(Number) })
      .from(gradingSubmissions)
      .where(where),
    db
      .select()
      .from(gradingSubmissions)
      .where(where)
      .orderBy(desc(gradingSubmissions.createdAt), desc(gradingSubmissions.id))
      .limit(pageSize)
      .offset((page - 1) * pageSize),
  ]);
  const total = totalRows[0]?.total ?? 0;

  const ids = rows.map((r) => r.id);
  const counts = ids.length
    ? await db
        .select({
          submissionId: gradingItems.submissionId,
          count: sql<number>`count(*)`.mapWith(Number),
          graded: sql<number>`sum(case when ${gradingItems.itemGrade} is not null then 1 else 0 end)`.mapWith(Number),
        })
        .from(gradingItems)
        .where(inArray(gradingItems.submissionId, ids))
        .groupBy(gradingItems.submissionId)
    : [];
  const countMap = new Map(counts.map((c) => [c.submissionId, c]));

  return {
    items: rows.map((r) => ({
      ...r,
      itemCount: countMap.get(r.id)?.count ?? 0,
      gradedCount: countMap.get(r.id)?.graded ?? 0,
    })),
    total,
    page,
    pageSize,
  };
}

/** KPI strip: number of live files per status + overdue. */
export async function countSubmissionsByStatus(db: DrizzleD1Database<any>) {
  const [rows, overdueRows] = await Promise.all([
    db
      .select({ status: gradingSubmissions.status, count: sql<number>`count(*)`.mapWith(Number) })
      .from(gradingSubmissions)
      .where(isNull(gradingSubmissions.deletedAt))
      .groupBy(gradingSubmissions.status),
    db
      .select({ count: sql<number>`count(*)`.mapWith(Number) })
      .from(gradingSubmissions)
      .where(
        and(
          isNull(gradingSubmissions.deletedAt),
          lt(gradingSubmissions.slaDeadline, new Date()),
          notInArray(gradingSubmissions.status, GRADING_CLOSED as GradingStatus[]),
        ),
      ),
  ]);
  const byStatus: Record<string, number> = {};
  let total = 0;
  for (const r of rows) {
    byStatus[r.status] = r.count;
    total += r.count;
  }
  return { byStatus, total, overdue: overdueRows[0]?.count ?? 0 };
}

/** Customer picker for "create on behalf of a customer". */
export async function searchGradingCustomers(db: DrizzleD1Database<any>, q: string, limit = 8) {
  const term = q.trim();
  const cols = {
    id: users.id,
    name: users.name,
    fullName: users.fullName,
    email: users.email,
    phone: users.phone,
    detailedAddress: users.detailedAddress,
  };
  const base = isNull(users.deletedAt);
  if (!term) return db.select(cols).from(users).where(base).orderBy(desc(users.createdAt)).limit(limit);
  const p = `%${term}%`;
  return db
    .select(cols)
    .from(users)
    .where(and(base, or(like(users.name, p), like(users.fullName, p), like(users.email, p), like(users.phone, p))))
    .orderBy(asc(users.name))
    .limit(limit);
}

/** Detail for admin: submission + customer account + names of people in the timeline. */
export async function getAdminSubmissionDetail(db: DrizzleD1Database<any>, id: string) {
  const detail = await getSubmissionDetail(db, id, undefined, true);
  if (!detail) return null;
  const actorIds = [...new Set([detail.userId, ...detail.events.map((e: any) => e.actorId).filter(Boolean)])] as string[];
  const people = actorIds.length
    ? await db
        .select({ id: users.id, name: users.name, fullName: users.fullName, email: users.email, phone: users.phone })
        .from(users)
        .where(inArray(users.id, actorIds))
    : [];
  const byId = new Map(people.map((p) => [p.id, p]));
  const nameOf = (uid: string | null) => {
    if (!uid) return null;
    const p = byId.get(uid);
    return p ? p.fullName || p.name || p.email : null;
  };
  return {
    ...detail,
    customer: byId.get(detail.userId) ?? null,
    events: detail.events.map((e: any) => ({ ...e, actorName: nameOf(e.actorId) })),
  };
}

function firstError(errors: Record<string, string>) {
  return Object.values(errors)[0] ?? 'Dữ liệu chưa hợp lệ';
}

function itemValues(item: SubmissionDraft['items'][number]) {
  return {
    cardName: item.cardName.trim(),
    setName: item.setName.trim(),
    cardNumber: item.cardNumber?.trim() || null,
    language: item.language?.trim() || 'Japanese',
    year: item.year?.trim() || null,
    rarity: item.rarity?.trim() || null,
    conditionNotes: item.conditionNotes?.trim() || null,
    frontImageKey: item.frontImageKey || null,
    backImageKey: item.backImageKey || null,
  };
}

async function assertCustomer(db: DrizzleD1Database<any>, userId: string) {
  const [u] = await db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.id, userId), isNull(users.deletedAt)))
    .limit(1);
  if (!u) throw new ValidationError('Khách hàng không tồn tại hoặc đã bị xoá', 'VALIDATION_FAILED');
}

/** Admin creates a submission on behalf of a customer. */
export async function adminCreateSubmission(db: DrizzleD1Database<any>, adminId: string, draft: SubmissionDraft) {
  const errors = validateSubmissionDraft(draft);
  if (Object.keys(errors).length) throw new ValidationError(firstError(errors), 'VALIDATION_FAILED');
  await assertCustomer(db, draft.userId);

  const id = createId();
  const submissionNo = await generateSubmissionNo(db);
  const now = new Date();
  const status = (draft.initialStatus ?? 'SUBMITTED') as GradingStatus;
  const extra: Record<string, any> = {};
  if (status !== 'DRAFT') extra.submittedAt = now;
  if (status === 'RECEIVED') {
    const settings = await getAutoloadSettings(db as any);
    const slaDays = parseInt(settings['grading.sla_days'] ?? '7', 10) || 7;
    extra.receivedAt = now;
    extra.slaDeadline = new Date(now.getTime() + slaDays * 86400000);
  }

  const ops: any[] = [
    db.insert(gradingSubmissions).values({
      id,
      submissionNo,
      userId: draft.userId,
      contactName: draft.contactName.trim(),
      contactPhone: normalizePhone(draft.contactPhone),
      contactEmail: draft.contactEmail?.trim() || null,
      shippingAddress: draft.shippingAddress.trim(),
      customerNote: draft.customerNote?.trim() || null,
      notes: draft.notes?.trim() || null,
      serviceLevel: (draft.serviceLevel as any) || 'STANDARD',
      serviceFee: draft.serviceFee ?? null,
      feePaid: !!draft.feePaid,
      feePaidAt: draft.feePaid ? now : null,
      trackingCode: draft.trackingCode?.trim() || null,
      status,
      createdBy: adminId,
      createdAt: now,
      ...extra,
    }),
    ...draft.items.map((item, idx) =>
      db.insert(gradingItems).values({ id: createId(), submissionId: id, ...itemValues(item), sortOrder: idx, createdAt: now }),
    ),
    db.insert(gradingEvents).values({
      id: createId(),
      submissionId: id,
      eventType: 'created_by_admin',
      payload: JSON.stringify({ status, items: draft.items.length }),
      actorId: adminId,
      actorRole: 'admin',
      createdAt: now,
    }),
  ];
  if (status !== 'DRAFT') {
    ops.push(
      db.insert(notifications).values({
        id: createId(),
        userId: draft.userId,
        type: 'grading',
        refType: 'grading_submission',
        refId: id,
        title: `Cửa hàng đã tạo hồ sơ thẩm định #${submissionNo} cho bạn`,
        body: `Hồ sơ gồm ${draft.items.length} thẻ, trạng thái: ${gradingStatusLabel(status)}.`,
        createdAt: now,
      }),
    );
  }
  await db.batch(ops as any);
  return { id, submissionNo };
}

/** Admin edits contact, service, fee and the card list. Certified cards stay locked. */
export async function adminUpdateSubmission(db: DrizzleD1Database<any>, id: string, adminId: string, draft: SubmissionDraft) {
  const detail = await getSubmissionDetail(db, id, adminId, true);
  if (!detail) throw new NotFoundError('Không tìm thấy hồ sơ thẩm định');
  const errors = validateSubmissionDraft(draft);
  if (Object.keys(errors).length) throw new ValidationError(firstError(errors), 'VALIDATION_FAILED');
  if (draft.userId !== detail.userId) await assertCustomer(db, draft.userId);

  const keepIds = new Set(draft.items.map((i) => i.id).filter(Boolean) as string[]);
  const removed = detail.items.filter((i: any) => !keepIds.has(i.id));
  const lockedRemoved = removed.filter((i: any) => i.certNumber);
  if (lockedRemoved.length) {
    throw new ValidationError(
      `Thẻ “${lockedRemoved[0]!.cardName}” đã cấp chứng nhận, không thể xoá khỏi hồ sơ`,
      'VALIDATION_FAILED',
    );
  }

  const now = new Date();
  const feePaid = !!draft.feePaid;
  const ops: any[] = [
    db
      .update(gradingSubmissions)
      .set({
        userId: draft.userId,
        contactName: draft.contactName.trim(),
        contactPhone: normalizePhone(draft.contactPhone),
        contactEmail: draft.contactEmail?.trim() || null,
        shippingAddress: draft.shippingAddress.trim(),
        customerNote: draft.customerNote?.trim() || null,
        notes: draft.notes?.trim() || null,
        serviceLevel: (draft.serviceLevel as any) || 'STANDARD',
        serviceFee: draft.serviceFee ?? null,
        feePaid,
        feePaidAt: feePaid ? (detail.feePaidAt ?? now) : null,
        trackingCode: draft.trackingCode?.trim() || null,
        updatedAt: now,
        updatedBy: adminId,
      })
      .where(eq(gradingSubmissions.id, id)),
  ];
  const existing = new Map<string, any>(detail.items.map((i: any) => [i.id, i]));
  draft.items.forEach((item, idx) => {
    const prev = item.id ? existing.get(item.id) : undefined;
    if (prev) {
      // Certified cards: only the order may change, their public record must not drift.
      ops.push(
        db
          .update(gradingItems)
          .set(prev.certNumber ? { sortOrder: idx } : { ...itemValues(item), sortOrder: idx })
          .where(and(eq(gradingItems.id, prev.id), eq(gradingItems.submissionId, id))),
      );
    } else {
      ops.push(
        db.insert(gradingItems).values({ id: createId(), submissionId: id, ...itemValues(item), sortOrder: idx, createdAt: now }),
      );
    }
  });
  if (removed.length) {
    ops.push(
      db.delete(gradingItems).where(
        inArray(
          gradingItems.id,
          removed.map((r: any) => r.id),
        ),
      ),
    );
  }
  ops.push(
    db.insert(gradingEvents).values({
      id: createId(),
      submissionId: id,
      eventType: 'edited',
      payload: JSON.stringify({ items: draft.items.length, removed: removed.length }),
      actorId: adminId,
      actorRole: 'admin',
      createdAt: now,
    }),
  );
  await db.batch(ops as any);
  return getSubmissionDetail(db, id, adminId, true);
}

/**
 * Move a submission to ANY status. Backward moves, cancel and reject need a reason (stored in the event).
 * CERTIFIED goes through certification so every card gets its public cert number.
 */
export async function adminChangeStatus(
  db: DrizzleD1Database<any>,
  id: string,
  adminId: string,
  input: { toStatus: GradingStatus; note?: string; trackingCode?: string },
) {
  const detail = await getSubmissionDetail(db, id, adminId, true);
  if (!detail) throw new NotFoundError('Không tìm thấy hồ sơ thẩm định');
  if (detail.status === input.toStatus) throw new ValidationError('Hồ sơ đang ở trạng thái này rồi', 'VALIDATION_FAILED');
  const note = input.note?.trim() || undefined;
  if (noteRequiredFor(detail.status, input.toStatus) && !note) {
    throw new ValidationError('Vui lòng ghi lý do cho thay đổi này', 'VALIDATION_FAILED');
  }
  if (input.toStatus === 'CERTIFIED') return certifyGradingSubmission(db, id, adminId);
  return updateGradingStatus(db, id, input.toStatus, adminId, {
    note,
    trackingCode: input.trackingCode?.trim() || undefined,
    rejectReason: input.toStatus === 'REJECTED' ? note : undefined,
  });
}

/** Grade (or clear the grade of) one card; certified cards are locked. */
export async function adminSetItemGrade(
  db: DrizzleD1Database<any>,
  submissionId: string,
  itemId: string,
  grade: string | null,
  adminId: string,
) {
  const [item] = await db
    .select()
    .from(gradingItems)
    .where(and(eq(gradingItems.id, itemId), eq(gradingItems.submissionId, submissionId)))
    .limit(1);
  if (!item) throw new NotFoundError('Không tìm thấy thẻ trong hồ sơ');
  if (item.certNumber) throw new ValidationError('Thẻ đã cấp chứng nhận, không đổi điểm được', 'VALIDATION_FAILED');
  const now = new Date();
  await db.batch([
    db
      .update(gradingItems)
      .set({ itemGrade: grade || null })
      .where(eq(gradingItems.id, itemId)),
    db.insert(gradingEvents).values({
      id: createId(),
      submissionId,
      eventType: 'grade_set',
      payload: JSON.stringify({ itemId, cardName: item.cardName, grade: grade || null }),
      actorId: adminId,
      actorRole: 'admin',
      createdAt: now,
    }),
  ] as any);
}

/** Soft delete (kept for audit, hidden everywhere). */
export async function adminDeleteSubmission(db: DrizzleD1Database<any>, id: string, adminId: string) {
  const [sub] = await db
    .select({ id: gradingSubmissions.id, submissionNo: gradingSubmissions.submissionNo })
    .from(gradingSubmissions)
    .where(and(eq(gradingSubmissions.id, id), isNull(gradingSubmissions.deletedAt)))
    .limit(1);
  if (!sub) throw new NotFoundError('Không tìm thấy hồ sơ thẩm định');
  const now = new Date();
  await db.batch([
    db.update(gradingSubmissions).set({ deletedAt: now, updatedAt: now, updatedBy: adminId }).where(eq(gradingSubmissions.id, id)),
    db.insert(gradingEvents).values({
      id: createId(),
      submissionId: id,
      eventType: 'deleted',
      actorId: adminId,
      actorRole: 'admin',
      createdAt: now,
    }),
  ] as any);
  return sub;
}

/* ───────────── Page actions shared by the admin list and detail screens ───────────── */

export type GradingIntentResult = { ok: boolean; message: string; intent?: string; deleted?: boolean };

/**
 * Handles `intent` = status | fee | grade | delete from an admin page form post.
 * Caller has already checked the admin session.
 */
export async function handleGradingAdminIntent(
  db: DrizzleD1Database<any>,
  actor: { id: string; email?: string | null },
  form: FormData,
  audit: (input: { action: string; resourceId: string; summary: string; metadata?: Record<string, unknown> }) => Promise<void>,
): Promise<{ status: number; body: GradingIntentResult }> {
  const intent = String(form.get('intent') ?? '');
  const id = String(form.get('id') ?? '');
  if (!id) return { status: 400, body: { ok: false, intent, message: 'Thiếu mã hồ sơ' } };
  try {
    if (intent === 'status') {
      const toStatus = String(form.get('toStatus') ?? '') as GradingStatus;
      if (!GRADING_STATUS_SET.has(toStatus))
        return { status: 400, body: { ok: false, intent, message: 'Trạng thái không hợp lệ' } };
      const before = await getSubmissionDetail(db, id, actor.id, true);
      if (!before) return { status: 404, body: { ok: false, intent, message: 'Không tìm thấy hồ sơ thẩm định' } };
      const note = String(form.get('note') ?? '');
      await adminChangeStatus(db, id, actor.id, { toStatus, note, trackingCode: String(form.get('trackingCode') ?? '') });
      await audit({
        action: 'GRADING_STATUS_CHANGED',
        resourceId: id,
        summary: `Hồ sơ #${before.submissionNo}: ${gradingStatusLabel(before.status)} → ${gradingStatusLabel(toStatus)}${note.trim() ? ` (lý do: ${note.trim()})` : ''}`,
        metadata: { from: before.status, to: toStatus },
      });
      return {
        status: 200,
        body: { ok: true, intent, message: `Đã chuyển hồ sơ #${before.submissionNo} sang “${gradingStatusLabel(toStatus)}”` },
      };
    }
    if (intent === 'fee') {
      const raw = String(form.get('serviceFee') ?? '').replace(/\D/g, '');
      const fee = raw ? parseInt(raw, 10) : 0;
      const feePaid = form.get('feePaid') === 'true';
      const res = await setGradingFee(db, id, actor.id, fee, feePaid);
      await audit({
        action: 'GRADING_FEE_SET',
        resourceId: id,
        summary: `Hồ sơ #${res?.submissionNo}: phí ${fee.toLocaleString('vi-VN')}đ${feePaid ? ', đã thu' : ', chưa thu'}`,
      });
      return { status: 200, body: { ok: true, intent, message: 'Đã lưu phí thẩm định' } };
    }
    if (intent === 'grade') {
      const itemId = String(form.get('itemId') ?? '');
      const grade = String(form.get('grade') ?? '');
      await adminSetItemGrade(db, id, itemId, grade || null, actor.id);
      return { status: 200, body: { ok: true, intent, message: grade ? `Đã lưu điểm ${grade}` : 'Đã bỏ điểm của thẻ' } };
    }
    if (intent === 'delete') {
      const sub = await adminDeleteSubmission(db, id, actor.id);
      await audit({ action: 'GRADING_DELETED', resourceId: id, summary: `Xoá hồ sơ thẩm định #${sub.submissionNo}` });
      return { status: 200, body: { ok: true, intent, deleted: true, message: `Đã xoá hồ sơ #${sub.submissionNo}` } };
    }
    return { status: 400, body: { ok: false, intent, message: 'Thao tác không hợp lệ' } };
  } catch (e: any) {
    return { status: e?.statusCode ?? 500, body: { ok: false, intent, message: e?.message || 'Có lỗi xảy ra, vui lòng thử lại' } };
  }
}

const GRADING_STATUS_SET = new Set<string>([
  'DRAFT',
  'SUBMITTED',
  'AWAITING_CARDS',
  'RECEIVED',
  'IN_REVIEW',
  'GRADED',
  'CERTIFIED',
  'RETURNING',
  'COMPLETED',
  'REJECTED',
  'CANCELLED',
  'NEEDS_INFO',
]);
