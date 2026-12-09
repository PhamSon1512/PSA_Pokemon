import type { Route } from './+types/sitemap[.]xml';
import { and, eq, isNull } from 'drizzle-orm';
import { getDb } from '~/.server/db';
import { cards, posts, products } from '~/models';

function escapeXml(str: string) {
  return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const origin = new URL(request.url).origin;
  const db = getDb(context);

  const [activeProducts, activeCards, publishedPosts] = await Promise.all([
    db
      .select({ slug: products.slug, updatedAt: products.updatedAt, createdAt: products.createdAt })
      .from(products)
      .where(and(eq(products.status, 'ACTIVE'), isNull(products.deletedAt)))
      .limit(500),
    db
      .select({ certNumber: cards.certNumber, updatedAt: cards.updatedAt, createdAt: cards.createdAt })
      .from(cards)
      .where(and(eq(cards.status, 'ACTIVE'), isNull(cards.deletedAt)))
      .limit(500),
    db
      .select({ slug: posts.slug, updatedAt: posts.updatedAt, createdAt: posts.createdAt })
      .from(posts)
      .where(eq(posts.status, 'PUBLISHED'))
      .limit(200),
  ]);

  const staticUrls = ['/', '/products', '/grading', '/graded-cards', '/blog', '/verify'];
  const entries: string[] = staticUrls.map(
    (path) => `<url><loc>${escapeXml(origin + path)}</loc><changefreq>daily</changefreq></url>`,
  );

  for (const p of activeProducts) {
    const dt = (p.updatedAt || p.createdAt).toISOString();
    entries.push(`<url><loc>${escapeXml(`${origin}/products/${p.slug}`)}</loc><lastmod>${dt}</lastmod></url>`);
  }
  for (const c of activeCards) {
    const dt = (c.updatedAt || c.createdAt).toISOString();
    entries.push(`<url><loc>${escapeXml(`${origin}/verify/${c.certNumber}`)}</loc><lastmod>${dt}</lastmod></url>`);
  }
  for (const post of publishedPosts) {
    const dt = (post.updatedAt || post.createdAt).toISOString();
    entries.push(`<url><loc>${escapeXml(`${origin}/blog/${post.slug}`)}</loc><lastmod>${dt}</lastmod></url>`);
  }

  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entries.join('\n')}\n</urlset>`;

  return new Response(xml, {
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
      'Cache-Control': 'public, max-age=3600',
    },
  });
}
