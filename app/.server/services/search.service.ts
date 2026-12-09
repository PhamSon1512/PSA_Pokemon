import type { DrizzleDb } from '../db';
import { and, eq, isNull, or, sql } from 'drizzle-orm';
import { cards } from '~/models/card';
import { mysteryPackCards, mysteryPacks } from '~/models/mystery';
import { posts } from '~/models/post';
import { products } from '~/models/product';

export type SearchResult = {
  products: { id: string; name: string; slug: string; price: number; image: string | null }[];
  cards: { id: string; certNumber: string; cardName: string; itemGrade: string | null; image: string | null }[];
  posts: { id: string; title: string; slug: string; excerpt: string | null; image: string | null }[];
  mysteryCards: { id: string; name: string; rarity: string; image: string | null; packName: string }[];
};

export async function globalSearch(db: DrizzleDb, query: string, limit = 5): Promise<SearchResult> {
  const q = query.trim().slice(0, 80);
  if (q.length < 2) return { products: [], cards: [], posts: [], mysteryCards: [] };
  limit = Math.min(Math.max(1, limit || 5), 10);

  // Escape LIKE wildcards so "%" or "_" typed by a visitor match literally.
  const esc = (v: string) => v.replace(/[!%_]/g, (ch) => '!' + ch);
  const pattern = `%${esc(q)}%`;
  const certPattern = `%${esc(q.replace(/^#/, ''))}%`;

  const [foundProducts, foundCards, foundPosts, foundMystery] = await Promise.all([
    db
      .select({
        id: products.id,
        name: products.name,
        slug: products.slug,
        price: products.price,
        image: sql<string | null>`coalesce(${products.image}, json_extract(${products.images}, '$[0]'))`.as('image'),
      })
      .from(products)
      .where(and(sql`${products.name} LIKE ${pattern} ESCAPE '!'`, eq(products.status, 'ACTIVE'), isNull(products.deletedAt)))
      .limit(limit),
    db
      .select({
        id: cards.id,
        certNumber: cards.certNumber,
        cardName: cards.cardName,
        itemGrade: cards.itemGrade,
        image: cards.frontImage,
      })
      .from(cards)
      .where(
        and(
          or(sql`${cards.certNumber} LIKE ${certPattern} ESCAPE '!'`, sql`${cards.cardName} LIKE ${pattern} ESCAPE '!'`),
          isNull(cards.deletedAt),
        ),
      )
      .limit(limit),
    db
      .select({
        id: posts.id,
        title: posts.title,
        slug: posts.slug,
        excerpt: posts.excerpt,
        image: posts.coverImage,
      })
      .from(posts)
      .where(
        and(
          or(sql`${posts.title} LIKE ${pattern} ESCAPE '!'`, sql`${posts.excerpt} LIKE ${pattern} ESCAPE '!'`),
          eq(posts.status, 'PUBLISHED'),
        ),
      )
      .limit(limit),
    // Cards that can be pulled from packs on sale right now.
    db
      .select({
        id: mysteryPackCards.id,
        name: mysteryPackCards.name,
        rarity: mysteryPackCards.rarity,
        image: mysteryPackCards.imageUrl,
        packName: mysteryPacks.name,
      })
      .from(mysteryPackCards)
      .innerJoin(mysteryPacks, eq(mysteryPacks.id, mysteryPackCards.packId))
      .where(
        and(
          sql`${mysteryPackCards.name} LIKE ${pattern} ESCAPE '!'`,
          eq(mysteryPackCards.status, 'ACTIVE'),
          eq(mysteryPacks.status, 'ACTIVE'),
          isNull(mysteryPackCards.deletedAt),
          isNull(mysteryPacks.deletedAt),
        ),
      )
      .limit(limit),
  ]);

  return {
    products: foundProducts,
    cards: foundCards,
    posts: foundPosts,
    mysteryCards: foundMystery as SearchResult['mysteryCards'],
  };
}
