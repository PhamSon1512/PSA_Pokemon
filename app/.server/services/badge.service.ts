import type { DrizzleDb } from '../db';
import { and, desc, eq, isNull, sql } from 'drizzle-orm';
import { badges, productBadgeAssignments, products } from '~/models';
import { ValidationError } from '../errors';

export async function listBadges(db: DrizzleDb) {
  return db
    .select({
      id: badges.id,
      name: badges.name,
      color: badges.color,
      status: badges.status,
      createdAt: badges.createdAt,
    })
    .from(badges)
    .where(isNull(badges.deletedAt))
    .orderBy(desc(badges.createdAt));
}

export async function listBadgesWithCount(db: DrizzleDb) {
  const countSub = db
    .select({
      badgeId: productBadgeAssignments.badgeId,
      count: sql<number>`count(*)`.as('count'),
    })
    .from(productBadgeAssignments)
    .innerJoin(products, eq(productBadgeAssignments.productId, products.id))
    .where(isNull(products.deletedAt))
    .groupBy(productBadgeAssignments.badgeId)
    .as('pba_count');

  const rows = await db
    .select({
      id: badges.id,
      name: badges.name,
      color: badges.color,
      status: badges.status,
      createdAt: badges.createdAt,
      productCount: sql<number>`coalesce(${countSub.count}, 0)`.as('productCount'),
    })
    .from(badges)
    .leftJoin(countSub, eq(badges.id, countSub.badgeId))
    .where(isNull(badges.deletedAt))
    .orderBy(desc(badges.createdAt));

  return rows;
}

export async function listActiveBadges(db: DrizzleDb) {
  return db
    .select({
      id: badges.id,
      name: badges.name,
      color: badges.color,
      status: badges.status,
      createdAt: badges.createdAt,
    })
    .from(badges)
    .where(and(isNull(badges.deletedAt), eq(badges.status, 'ACTIVE')))
    .orderBy(desc(badges.createdAt));
}

export async function getBadgeById(db: DrizzleDb, id: string) {
  const [badge] = await db
    .select({
      id: badges.id,
      name: badges.name,
      color: badges.color,
      status: badges.status,
      createdAt: badges.createdAt,
    })
    .from(badges)
    .where(and(eq(badges.id, id), isNull(badges.deletedAt)))
    .limit(1);
  return badge ?? null;
}

export async function createBadge(db: DrizzleDb, data: any, actorId: string) {
  const [badge] = await db
    .insert(badges)
    .values({ ...data, createdBy: actorId })
    .returning();
  return badge;
}

export async function updateBadge(db: DrizzleDb, id: string, data: any) {
  const [badge] = await db
    .update(badges)
    .set({ ...data, updatedAt: new Date() })
    .where(eq(badges.id, id))
    .returning();
  return badge;
}

export async function deleteBadge(db: DrizzleDb, id: string) {
  // BR-BADGE-01: Không được xóa badge nếu còn product_badge_assignments active
  const [badge] = await db.select({ name: badges.name }).from(badges).where(eq(badges.id, id)).limit(1);

  const [activeCount] = await db
    .select({ count: sql<number>`count(*)`.as('count') })
    .from(productBadgeAssignments)
    .innerJoin(products, eq(productBadgeAssignments.productId, products.id))
    .where(and(eq(productBadgeAssignments.badgeId, id), isNull(products.deletedAt)));

  if (activeCount && activeCount.count > 0) {
    const badgeName = badge?.name ? `"${badge.name}"` : '';
    throw new ValidationError(
      `Không thể xóa nhãn ${badgeName} vì đang có ${activeCount.count} sản phẩm đang sử dụng`,
      'BADGE_IN_USE',
    );
  }

  await db.update(badges).set({ deletedAt: new Date() }).where(eq(badges.id, id));
  return true;
}
