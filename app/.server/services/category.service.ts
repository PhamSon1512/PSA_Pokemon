import type { DrizzleDb } from '../db';
import { and, desc, eq, isNull, sql } from 'drizzle-orm';
import { categories, products } from '~/models';
import { ValidationError } from '../errors';

export async function listCategories(db: DrizzleDb) {
  return db.select().from(categories).where(isNull(categories.deletedAt)).orderBy(desc(categories.createdAt));
}

export async function listActiveCategories(db: DrizzleDb) {
  return db
    .select()
    .from(categories)
    .where(and(isNull(categories.deletedAt), eq(categories.status, 'ACTIVE')))
    .orderBy(desc(categories.createdAt));
}

export async function getCategoryById(db: DrizzleDb, id: string) {
  const [category] = await db
    .select()
    .from(categories)
    .where(and(eq(categories.id, id), isNull(categories.deletedAt)))
    .limit(1);
  return category ?? null;
}

/** Categories with product count for admin list */
export async function listCategoriesWithCount(db: DrizzleDb) {
  const productCountSub = db
    .select({
      categoryId: products.categoryId,
      count: sql<number>`count(*)`.as('count'),
    })
    .from(products)
    .where(isNull(products.deletedAt))
    .groupBy(products.categoryId)
    .as('pc');

  const rows = await db
    .select({
      id: categories.id,
      name: categories.name,
      slug: categories.slug,
      description: categories.description,
      status: categories.status,
      createdAt: categories.createdAt,
      productCount: sql<number>`coalesce(${productCountSub.count}, 0)`.as('productCount'),
    })
    .from(categories)
    .leftJoin(productCountSub, eq(categories.id, productCountSub.categoryId))
    .where(isNull(categories.deletedAt))
    .orderBy(desc(categories.createdAt));

  return rows;
}

export async function createCategory(db: DrizzleDb, data: any, actorId: string) {
  const [category] = await db
    .insert(categories)
    .values({ ...data, createdBy: actorId })
    .returning();
  return category;
}

export async function updateCategory(db: DrizzleDb, id: string, data: any) {
  const [category] = await db
    .update(categories)
    .set({ ...data, updatedAt: new Date() })
    .where(eq(categories.id, id))
    .returning();
  return category;
}

export async function deleteCategory(db: DrizzleDb, id: string) {
  // BR-CAT-01: Không được xóa danh mục nếu còn sản phẩm active với categoryId đó
  const [cat] = await db.select({ name: categories.name }).from(categories).where(eq(categories.id, id)).limit(1);

  const [activeCount] = await db
    .select({ count: sql<number>`count(*)`.as('count') })
    .from(products)
    .where(and(eq(products.categoryId, id), isNull(products.deletedAt)));

  if (activeCount && activeCount.count > 0) {
    const catName = cat?.name ? `"${cat.name}"` : '';
    throw new ValidationError(
      `Không thể xóa danh mục ${catName} vì đang có ${activeCount.count} sản phẩm đang sử dụng`,
      'CATEGORY_IN_USE',
    );
  }

  await db.update(categories).set({ deletedAt: new Date() }).where(eq(categories.id, id));
  return true;
}
