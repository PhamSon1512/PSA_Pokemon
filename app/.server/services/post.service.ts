import type { PostDraft, PostStatus } from '~/components/admin/blog/post-form';
import { and, desc, eq, ne, sql } from 'drizzle-orm';
import { type DrizzleD1Database } from 'drizzle-orm/d1';
import { plainTextLength, POST_CATEGORIES, validatePostDraft } from '~/components/admin/blog/post-form';
import { posts } from '~/models/post';
import { users } from '~/models/user';

/** Public read: only PUBLISHED posts are visible (drafts and hidden posts 404). Does not count a view. */
export async function getPostBySlug(db: DrizzleD1Database<any>, slug: string) {
  const [post] = await db
    .select()
    .from(posts)
    .where(and(eq(posts.slug, slug), eq(posts.status, 'PUBLISHED')))
    .limit(1);
  return post;
}

/** Atomic +1 (no read-modify-write race). Callers run it in waitUntil so the page does not wait for the write. */
export function countPostView(db: DrizzleD1Database<any>, id: string) {
  return db
    .update(posts)
    .set({ viewCount: sql`coalesce(${posts.viewCount}, 0) + 1` })
    .where(eq(posts.id, id));
}

export async function getPublicPosts(db: DrizzleD1Database<any>, limit = 60) {
  return db.select().from(posts).where(eq(posts.status, 'PUBLISHED')).orderBy(desc(posts.publishedAt)).limit(limit);
}

export async function listAdminPosts(db: DrizzleD1Database<any>) {
  return db.select().from(posts).orderBy(desc(posts.createdAt));
}

export async function createPost(db: DrizzleD1Database<any>, data: any, actorId: string) {
  const [post] = await db
    .insert(posts)
    .values({ ...data, authorId: actorId })
    .returning();
  return post;
}

export async function updatePost(db: DrizzleD1Database<any>, id: string, data: any) {
  const [post] = await db
    .update(posts)
    .set({ ...data, updatedAt: new Date() })
    .where(eq(posts.id, id))
    .returning();
  return post;
}

export async function deletePost(db: DrizzleD1Database<any>, id: string) {
  await db.delete(posts).where(eq(posts.id, id));
  return true;
}

/* ═════════════════════════ Admin back-office ═════════════════════════ */

/** Admin list with the author's display name. */
export async function listAdminPostsWithAuthor(db: DrizzleD1Database<any>) {
  const rows = await db
    .select({
      id: posts.id,
      title: posts.title,
      slug: posts.slug,
      excerpt: posts.excerpt,
      coverImage: posts.coverImage,
      category: posts.category,
      status: posts.status,
      publishedAt: posts.publishedAt,
      viewCount: posts.viewCount,
      createdAt: posts.createdAt,
      updatedAt: posts.updatedAt,
      authorName: users.fullName,
      authorUsername: users.name,
      authorEmail: users.email,
    })
    .from(posts)
    .leftJoin(users, eq(users.id, posts.authorId))
    .orderBy(desc(posts.createdAt));
  return rows.map(({ authorName, authorUsername, authorEmail, ...r }) => ({
    ...r,
    author: authorName || authorUsername || authorEmail || null,
  }));
}

export async function getPostById(db: DrizzleD1Database<any>, id: string) {
  const [post] = await db.select().from(posts).where(eq(posts.id, id)).limit(1);
  return post ?? null;
}

export async function isPostSlugTaken(db: DrizzleD1Database<any>, slug: string, exceptId?: string) {
  const [row] = await db
    .select({ id: posts.id })
    .from(posts)
    .where(exceptId ? and(eq(posts.slug, slug), ne(posts.id, exceptId)) : eq(posts.slug, slug))
    .limit(1);
  return Boolean(row);
}

function toRow(d: PostDraft) {
  return {
    title: d.title.trim(),
    slug: d.slug.trim(),
    excerpt: d.excerpt.trim() || null,
    content: d.content || null,
    coverImage: d.coverImage || null,
    category: (POST_CATEGORIES.some((c) => c.value === d.category) ? d.category : 'NEWS') as any,
    status: d.status,
    seoTitle: d.seoTitle.trim() || null,
    seoDescription: d.seoDescription.trim() || null,
  };
}

export type PostSaveResult = { ok: true; id: string } | { ok: false; errors: Record<string, string> };

/** Validate + slug uniqueness + insert. publishedAt is stamped the first time it goes live. */
export async function adminCreatePost(db: DrizzleD1Database<any>, draft: PostDraft, actorId: string): Promise<PostSaveResult> {
  const errors = validatePostDraft(draft);
  if (!errors.slug && (await isPostSlugTaken(db, draft.slug))) errors.slug = 'Đường dẫn này đã có bài khác dùng, hãy sửa lại';
  if (Object.keys(errors).length) return { ok: false, errors };
  const now = new Date();
  const [post] = await db
    .insert(posts)
    .values({ ...toRow(draft), authorId: actorId, publishedAt: draft.status === 'PUBLISHED' ? now : null, createdAt: now })
    .returning({ id: posts.id });
  return { ok: true, id: post!.id };
}

export async function adminUpdatePost(db: DrizzleD1Database<any>, id: string, draft: PostDraft): Promise<PostSaveResult> {
  const current = await getPostById(db, id);
  if (!current) return { ok: false, errors: { form: 'Bài viết không còn tồn tại' } };
  const errors = validatePostDraft(draft);
  if (!errors.slug && (await isPostSlugTaken(db, draft.slug, id))) errors.slug = 'Đường dẫn này đã có bài khác dùng, hãy sửa lại';
  if (Object.keys(errors).length) return { ok: false, errors };
  const now = new Date();
  await db
    .update(posts)
    .set({
      ...toRow(draft),
      publishedAt: draft.status === 'PUBLISHED' ? (current.publishedAt ?? now) : current.publishedAt,
      updatedAt: now,
    })
    .where(eq(posts.id, id));
  return { ok: true, id };
}

/** Publish / hide from the list without opening the editor. */
export async function setPostStatus(db: DrizzleD1Database<any>, id: string, status: PostStatus) {
  const current = await getPostById(db, id);
  if (!current) return null;
  if (status === 'PUBLISHED' && plainTextLength(current.content ?? '') === 0) {
    throw new Error('Bài viết chưa có nội dung, hãy mở trang sửa để viết nội dung trước khi xuất bản');
  }
  const now = new Date();
  const [post] = await db
    .update(posts)
    .set({ status, publishedAt: status === 'PUBLISHED' ? (current.publishedAt ?? now) : current.publishedAt, updatedAt: now })
    .where(eq(posts.id, id))
    .returning();
  return post;
}
