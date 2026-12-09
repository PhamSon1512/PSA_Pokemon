import type { ListOptions } from './_pagination';
import { and, count, desc, eq, isNull, like, or } from 'drizzle-orm';
import { type DrizzleD1Database } from 'drizzle-orm/d1';
import { cards } from '~/models/card';
import { clampLimit, cursorCondition, toPage } from './_pagination';

export async function getCardByCertNumber(db: DrizzleD1Database<any>, certNumber: string) {
  const [card] = await db
    .select()
    .from(cards)
    .where(and(eq(cards.certNumber, certNumber), isNull(cards.deletedAt)))
    .limit(1);
  return card;
}

export async function searchCards(db: DrizzleD1Database<any>, q?: string) {
  // One WHERE: a second .where() on a $dynamic query replaces the first, which let deleted cards through.
  const term = q?.trim();
  const search = term ? or(like(cards.certNumber, `%${term.replace(/^#/, '')}%`), like(cards.cardName, `%${term}%`)) : undefined;
  return db
    .select()
    .from(cards)
    .where(and(isNull(cards.deletedAt), search))
    .orderBy(desc(cards.createdAt))
    .limit(10);
}

/** Cursor-paginated (max 50 per page). Returns { items, nextCursor }. */
export async function listAdminCards(db: DrizzleD1Database<any>, opts: ListOptions = {}) {
  const limit = clampLimit(opts.limit);
  const rows = await db
    .select()
    .from(cards)
    .where(and(isNull(cards.deletedAt), cursorCondition(cards.createdAt, cards.id, opts.cursor)))
    .orderBy(desc(cards.createdAt), desc(cards.id))
    .limit(limit + 1);
  return toPage(rows, limit);
}

export async function createCard(db: DrizzleD1Database<any>, data: any, actorId: string) {
  const [card] = await db
    .insert(cards)
    .values({ ...data, createdBy: actorId })
    .returning();
  return card;
}

export async function updateCard(db: DrizzleD1Database<any>, id: string, data: any, actorId: string) {
  const [card] = await db
    .update(cards)
    .set({ ...data, updatedBy: actorId, updatedAt: new Date() })
    .where(eq(cards.id, id))
    .returning();
  return card;
}

export async function deleteCard(db: DrizzleD1Database<any>, id: string, actorId: string) {
  await db.update(cards).set({ deletedBy: actorId, deletedAt: new Date() }).where(eq(cards.id, id));
  return true;
}

// ─── Admin: certificates page (Chứng nhận) ─────────────────────────────────────

/** Offset-paginated list with search, status filter and per-status counts. */
export async function adminListCertificates(
  db: DrizzleD1Database<any>,
  opts: { q?: string; status?: string; page?: number; size?: number } = {},
) {
  const size = Math.min(Math.max(opts.size ?? 20, 5), 100);
  const page = Math.max(opts.page ?? 1, 1);
  const conds: any[] = [isNull(cards.deletedAt)];
  if (opts.status && ['PENDING', 'APPROVED', 'ACTIVE', 'INACTIVE'].includes(opts.status)) {
    conds.push(eq(cards.status, opts.status as any));
  }
  const q = opts.q?.trim();
  if (q) {
    const p = `%${q.replace(/^#/, '')}%`;
    conds.push(or(like(cards.certNumber, p), like(cards.cardName, p), like(cards.brandTitle, p), like(cards.subject, p)));
  }
  const where = and(...conds);
  const [items, [{ total }], statusRows] = await Promise.all([
    db
      .select()
      .from(cards)
      .where(where)
      .orderBy(desc(cards.createdAt), desc(cards.id))
      .limit(size)
      .offset((page - 1) * size),
    db.select({ total: count() }).from(cards).where(where),
    db.select({ status: cards.status, n: count() }).from(cards).where(isNull(cards.deletedAt)).groupBy(cards.status),
  ]);
  return {
    items,
    total: Number(total),
    page,
    size,
    counts: Object.fromEntries(statusRows.map((r: any) => [r.status, Number(r.n)])) as Record<string, number>,
  };
}

/** Any card holding this cert number, including deleted ones (the DB column is UNIQUE). */
export async function findCardByCertNumberAny(db: DrizzleD1Database<any>, certNumber: string) {
  const [card] = await db
    .select({ id: cards.id, cardName: cards.cardName, deletedAt: cards.deletedAt })
    .from(cards)
    .where(eq(cards.certNumber, certNumber))
    .limit(1);
  return card ?? null;
}

export async function getCardById(db: DrizzleD1Database<any>, id: string) {
  const [card] = await db
    .select()
    .from(cards)
    .where(and(eq(cards.id, id), isNull(cards.deletedAt)))
    .limit(1);
  return card ?? null;
}
