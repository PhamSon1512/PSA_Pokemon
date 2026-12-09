import type { DrizzleDb } from '../db';
import { and, eq, inArray } from 'drizzle-orm';
import { cards, featuredItems, products } from '~/models';
import { ValidationError } from '../errors';

export async function listFeaturedItems(db: DrizzleDb, section = 'homepage') {
  const rows = await db.select().from(featuredItems).where(eq(featuredItems.section, section)).orderBy(featuredItems.sortOrder);

  if (rows.length === 0) return [];

  const productIds = rows.filter((r) => r.type === 'product').map((r) => r.refId);
  const cardIds = rows.filter((r) => r.type === 'card').map((r) => r.refId);

  const [productList, cardList] = await Promise.all([
    productIds.length > 0 ? db.select().from(products).where(inArray(products.id, productIds)) : [],
    cardIds.length > 0 ? db.select().from(cards).where(inArray(cards.id, cardIds)) : [],
  ]);

  const productMap = new Map(productList.map((p) => [p.id, p]));
  const cardMap = new Map(cardList.map((c) => [c.id, c]));

  return rows.map((r) => ({
    ...r,
    item: r.type === 'product' ? (productMap.get(r.refId) ?? null) : (cardMap.get(r.refId) ?? null),
  }));
}

export async function createFeaturedItem(
  db: DrizzleDb,
  data: {
    type: 'product' | 'card';
    refId: string;
    section?: string;
    sortOrder?: number;
  },
  actorId?: string,
) {
  const section = data.section || 'homepage';

  // BR-FEAT-01: Mỗi (refId, section) chỉ xuất hiện 1 lần
  const [existing] = await db
    .select()
    .from(featuredItems)
    .where(and(eq(featuredItems.refId, data.refId), eq(featuredItems.section, section)))
    .limit(1);

  if (existing) {
    throw new ValidationError('Mục này đã nằm trong danh sách nổi bật của mục này', 'FEATURED_ITEM_EXISTS');
  }

  const [created] = await db
    .insert(featuredItems)
    .values({
      type: data.type,
      refId: data.refId,
      section,
      sortOrder: data.sortOrder ?? 0,
      createdBy: actorId,
    })
    .returning();

  return created;
}

export async function deleteFeaturedItem(db: DrizzleDb, id: string) {
  await db.delete(featuredItems).where(eq(featuredItems.id, id));
  return true;
}

export async function reorderFeaturedItems(db: DrizzleDb, items: { id: string; sortOrder: number }[]) {
  for (const item of items) {
    await db.update(featuredItems).set({ sortOrder: item.sortOrder }).where(eq(featuredItems.id, item.id));
  }
  return true;
}
