import { and, asc, count, desc, eq, gt, inArray, isNull, like, lt, or } from 'drizzle-orm';
import { type DrizzleD1Database } from 'drizzle-orm/d1';
import { badges } from '~/models/badge';
import { categories } from '~/models/category';
import { products } from '~/models/product';
import { productBadgeAssignments } from '~/models/product_badge_assignment';
import { productVariants } from '~/models/product_variant';
import { clampLimit, cursorCondition, encodeCursor } from './_pagination';

export interface ListAdminProductsParams {
  page?: number;
  pageSize?: number;
  search?: string;
  category?: string;
  status?: string;
  sortBy?: string;
}

function summarizeVariants(product: any, activeVariants: any[]) {
  let minVariantPrice, maxVariantPrice;
  if (activeVariants.length > 0) {
    const prices = activeVariants.map((v) => v.price);
    minVariantPrice = Math.min(...prices);
    maxVariantPrice = Math.max(...prices);
  }
  return { ...product, variants: activeVariants, minVariantPrice, maxVariantPrice };
}

/** One query for the whole page (no N+1): variants of all variant-enabled products are fetched together. */
async function attachVariantsBatch(db: DrizzleD1Database<any>, rows: any[]) {
  const ids = rows.filter((r) => r.hasVariants).map((r) => r.id);
  if (ids.length === 0) return rows;
  const variants = await db
    .select()
    .from(productVariants)
    .where(and(inArray(productVariants.productId, ids), isNull(productVariants.deletedAt)));
  const byProduct = new Map<string, any[]>();
  for (const v of variants) {
    const list = byProduct.get(v.productId) ?? [];
    list.push(v);
    byProduct.set(v.productId, list);
  }
  return rows.map((r) => (r.hasVariants ? summarizeVariants(r, byProduct.get(r.id) ?? []) : r));
}

async function attachVariants(db: DrizzleD1Database<any>, product: any) {
  if (!product || !product.hasVariants) return product;
  const variants = await db
    .select()
    .from(productVariants)
    .where(and(eq(productVariants.productId, product.id), isNull(productVariants.deletedAt)));

  const activeVariants = variants || [];
  let minVariantPrice, maxVariantPrice;
  if (activeVariants.length > 0) {
    const prices = activeVariants.map((v) => v.price);
    minVariantPrice = Math.min(...prices);
    maxVariantPrice = Math.max(...prices);
  }

  return { ...product, variants: activeVariants, minVariantPrice, maxVariantPrice };
}

/** Attach badges from product_badge_assignments join table */
async function attachBadgesBatch(db: DrizzleD1Database<any>, rows: any[]) {
  if (rows.length === 0) return rows;
  const ids = rows.map((r) => r.id);
  const assignments = await db
    .select({
      productId: productBadgeAssignments.productId,
      badgeId: badges.id,
      badgeName: badges.name,
      badgeColor: badges.color,
    })
    .from(productBadgeAssignments)
    .innerJoin(badges, eq(productBadgeAssignments.badgeId, badges.id))
    .where(inArray(productBadgeAssignments.productId, ids));

  const byProduct = new Map<
    string,
    { names: string[]; ids: string[]; items: { id: string; name: string; color: string | null }[] }
  >();
  for (const a of assignments) {
    const list = byProduct.get(a.productId) ?? { names: [], ids: [], items: [] };
    list.names.push(a.badgeName);
    list.ids.push(a.badgeId);
    list.items.push({ id: a.badgeId, name: a.badgeName, color: a.badgeColor });
    byProduct.set(a.productId, list);
  }

  return rows.map((r) => {
    const b = byProduct.get(r.id);
    return {
      ...r,
      badges: b && b.names.length > 0 ? b.names : r.badges || [],
      badgeIds: b ? b.ids : [],
      badgeItems: b ? b.items : [],
    };
  });
}

async function attachBadges(db: DrizzleD1Database<any>, product: any) {
  if (!product) return product;
  const [withBadges] = await attachBadgesBatch(db, [product]);
  return withBadges;
}

export async function getProductBySlug(db: DrizzleD1Database<any>, slug: string, publicOnly = false) {
  const conditions: any[] = [eq(products.slug, slug), isNull(products.deletedAt)];
  if (publicOnly) conditions.push(eq(products.status, 'ACTIVE'));
  const [product] = await db
    .select()
    .from(products)
    .where(and(...conditions))
    .limit(1);
  if (!product) return null;
  return attachBadges(db, await attachVariants(db, product));
}

export async function getRelatedProducts(db: DrizzleD1Database<any>, categoryId: string, excludeSlug: string, limit = 6) {
  const rows = await db
    .select()
    .from(products)
    .where(and(eq(products.categoryId, categoryId), eq(products.status, 'ACTIVE'), isNull(products.deletedAt)))
    .orderBy(desc(products.sold), desc(products.createdAt))
    .limit(limit + 1);

  const filtered = rows.filter((r) => r.slug !== excludeSlug).slice(0, limit);
  const withVariants = await attachVariantsBatch(db, filtered);
  return attachBadgesBatch(db, withVariants);
}

export async function listPublicProducts(
  db: DrizzleD1Database<any>,
  opts: {
    category?: string;
    search?: string;
    sort?: 'new' | 'price_asc' | 'price_desc';
    cursor?: string;
    limit?: number;
  } = {},
) {
  const limit = Math.min(Math.max(opts.limit ?? 24, 1), 48);
  const conditions: any[] = [eq(products.status, 'ACTIVE'), isNull(products.deletedAt)];

  if (opts.category && opts.category !== 'all') {
    const [cat] = await db
      .select({ id: categories.id })
      .from(categories)
      .where(and(or(eq(categories.id, opts.category), eq(categories.slug, opts.category)), isNull(categories.deletedAt)))
      .limit(1);
    if (cat) {
      conditions.push(eq(products.categoryId, cat.id));
    } else {
      return { items: [], nextCursor: null as string | null };
    }
  }

  if (opts.search?.trim()) {
    const pattern = `%${opts.search.trim()}%`;
    conditions.push(or(like(products.name, pattern), like(products.description, pattern)));
  }

  // Keyset cursor matching the ORDER BY below (ids are random cuid2, so "id < cursor" alone skips/repeats rows).
  const priceSort = opts.sort === 'price_asc' || opts.sort === 'price_desc';
  if (opts.cursor) {
    if (priceSort) {
      const [p, cid] = opts.cursor.split('~');
      const price = Number(p);
      if (Number.isFinite(price) && cid) {
        const beyond = opts.sort === 'price_asc' ? gt(products.price, price) : lt(products.price, price);
        conditions.push(or(beyond, and(eq(products.price, price), lt(products.id, cid))));
      }
    } else {
      const cond = cursorCondition(products.createdAt, products.id, opts.cursor);
      if (cond) conditions.push(cond);
    }
  }

  const orderBy =
    opts.sort === 'price_asc'
      ? [asc(products.price), desc(products.id)]
      : opts.sort === 'price_desc'
        ? [desc(products.price), desc(products.id)]
        : [desc(products.createdAt), desc(products.id)];

  const rows = await db
    .select()
    .from(products)
    .where(and(...conditions))
    .orderBy(...orderBy)
    .limit(limit + 1);

  const hasMore = rows.length > limit;
  const pageRows = hasMore ? rows.slice(0, limit) : rows;
  const last = pageRows[pageRows.length - 1];
  const nextCursor = hasMore && last ? (priceSort ? `${last.price}~${last.id}` : encodeCursor(last.createdAt, last.id)) : null;

  const withVariants = await attachVariantsBatch(db, pageRows);
  const items = await attachBadgesBatch(db, withVariants);
  return { items, nextCursor };
}

export async function getProductById(db: DrizzleD1Database<any>, id: string) {
  const [product] = await db
    .select()
    .from(products)
    .where(and(eq(products.id, id), isNull(products.deletedAt)))
    .limit(1);
  return attachBadges(db, await attachVariants(db, product));
}

export async function getPublicProducts(db: DrizzleD1Database<any>, limit = 24) {
  const rows = await db
    .select()
    .from(products)
    .where(and(eq(products.status, 'ACTIVE'), isNull(products.deletedAt)))
    .orderBy(desc(products.createdAt))
    .limit(limit);
  const withVariants = await attachVariantsBatch(db, rows);
  return attachBadgesBatch(db, withVariants);
}

export async function listAdminProducts(db: DrizzleD1Database<any>, params: ListAdminProductsParams = {}) {
  const { page = 1, search, category, status, sortBy = 'newest' } = params;
  const pageSize = clampLimit(params.pageSize);
  const offset = (page - 1) * pageSize;

  const conditions: any[] = [isNull(products.deletedAt)];
  if (category && category !== 'all') conditions.push(eq(products.category, category));
  if (status && status !== 'all') conditions.push(eq(products.status, status as any));
  if (search) {
    conditions.push(
      or(like(products.name, `%${search}%`), like(products.slug, `%${search}%`), like(products.category, `%${search}%`)),
    );
  }

  const where = and(...conditions);

  const orderBy =
    sortBy === 'price-asc'
      ? products.price
      : sortBy === 'price-desc'
        ? desc(products.price)
        : sortBy === 'stock-desc'
          ? desc(products.stock)
          : desc(products.createdAt);

  const [rows, [{ total }]] = await Promise.all([
    db.select().from(products).where(where).orderBy(orderBy).limit(pageSize).offset(offset),
    db.select({ total: count() }).from(products).where(where),
  ]);

  const productsWithVariants = await attachVariantsBatch(db, rows);
  const productsWithBadges = await attachBadgesBatch(db, productsWithVariants);

  return {
    products: productsWithBadges,
    total,
    page,
    pageSize,
    totalPages: Math.ceil(total / pageSize),
  };
}

export async function createProduct(db: DrizzleD1Database<any>, data: any, actorId: string) {
  const { variants, minVariantPrice, maxVariantPrice, badges: incomingBadges, badgeIds: incomingBadgeIds, ...productData } = data;

  const [product] = await db
    .insert(products)
    .values({ ...productData, createdBy: actorId })
    .returning();

  // Ghi product_badge_assignments qua db.batch
  let targetBadgeIds: string[] = [];
  if (incomingBadgeIds && Array.isArray(incomingBadgeIds)) {
    targetBadgeIds = incomingBadgeIds;
  } else if (incomingBadges && Array.isArray(incomingBadges) && incomingBadges.length > 0) {
    const badgeRows = await db.select({ id: badges.id }).from(badges).where(inArray(badges.name, incomingBadges));
    targetBadgeIds = badgeRows.map((b) => b.id);
  }

  if (targetBadgeIds.length > 0) {
    const batchQueries = targetBadgeIds.map((bId) =>
      db.insert(productBadgeAssignments).values({ productId: product.id, badgeId: bId }),
    );
    await db.batch(batchQueries as any);
  }

  if (product.hasVariants && variants && variants.length > 0) {
    const variantValues = variants.map((v: any) => ({
      ...v,
      productId: product.id,
      createdBy: actorId,
    }));
    await db.insert(productVariants).values(variantValues);
  }

  return attachBadges(db, await attachVariants(db, product));
}

export async function updateProduct(db: DrizzleD1Database<any>, id: string, data: any, actorId?: string) {
  const { variants, minVariantPrice, maxVariantPrice, badges: incomingBadges, badgeIds: incomingBadgeIds, ...productData } = data;

  const [product] = await db
    .update(products)
    .set({ ...productData, updatedAt: new Date() })
    .where(eq(products.id, id))
    .returning();

  // Ghi product_badge_assignments (xoá-rồi-chèn trong db.batch)
  if (incomingBadgeIds !== undefined || incomingBadges !== undefined) {
    let targetBadgeIds: string[] = [];
    if (incomingBadgeIds && Array.isArray(incomingBadgeIds)) {
      targetBadgeIds = incomingBadgeIds;
    } else if (incomingBadges && Array.isArray(incomingBadges) && incomingBadges.length > 0) {
      const badgeRows = await db.select({ id: badges.id }).from(badges).where(inArray(badges.name, incomingBadges));
      targetBadgeIds = badgeRows.map((b) => b.id);
    }

    const batchQueries: any[] = [db.delete(productBadgeAssignments).where(eq(productBadgeAssignments.productId, id))];
    for (const bId of targetBadgeIds) {
      batchQueries.push(db.insert(productBadgeAssignments).values({ productId: id, badgeId: bId }));
    }
    await db.batch(batchQueries as any);
  }

  if (product.hasVariants && variants) {
    const existing = await db
      .select()
      .from(productVariants)
      .where(and(eq(productVariants.productId, id), isNull(productVariants.deletedAt)));

    const incomingIds = variants.map((v: any) => v.id).filter(Boolean);
    const toDelete = existing.filter((e) => !incomingIds.includes(e.id));

    if (toDelete.length > 0) {
      await db
        .update(productVariants)
        .set({ deletedAt: new Date() })
        .where(
          inArray(
            productVariants.id,
            toDelete.map((d) => d.id),
          ),
        );
    }

    for (const v of variants) {
      if (v.id) {
        const { id: vId, ...vData } = v;
        await db
          .update(productVariants)
          .set({ ...vData, updatedAt: new Date() })
          .where(eq(productVariants.id, vId));
      } else {
        await db.insert(productVariants).values({
          ...v,
          productId: id,
          createdBy: actorId,
        });
      }
    }
  }

  return attachBadges(db, await attachVariants(db, product));
}

export async function deleteProduct(db: DrizzleD1Database<any>, id: string) {
  await db.update(products).set({ deletedAt: new Date() }).where(eq(products.id, id));
  return true;
}
