import type { Route } from './+types/$slug';
import { Link } from 'react-router';
import { isbot } from 'isbot';
import { getDb } from '~/.server/db';
import { countPostView, getPostBySlug } from '~/.server/services/post.service';
import { sanitizeHtml } from '~/lib/sanitize';

export async function loader({ request, context, params }: Route.LoaderArgs) {
  const db = getDb(context);
  const post = await getPostBySlug(db, params.slug);
  if (!post) {
    throw new Response('Not Found', { status: 404 });
  }
  // Count real readers only, after the response (1 D1 write per view would otherwise block rendering).
  if (!isbot(request.headers.get('user-agent'))) {
    const pending = countPostView(db, post.id).catch(() => {});
    (context as any).cloudflare?.ctx?.waitUntil?.(pending);
  }
  // Sanitized on the server so the xss library stays out of the client bundle.
  return { post: { ...post, content: sanitizeHtml(post.content) } };
}

export function meta({ data }: Route.MetaArgs) {
  if (!data?.post) return [{ title: 'Not Found' }];
  const { post } = data;
  return [
    { title: post.seoTitle || post.title },
    { name: 'description', content: post.seoDescription || post.excerpt || '' },
    { property: 'og:title', content: post.seoTitle || post.title },
    { property: 'og:description', content: post.seoDescription || post.excerpt || '' },
    { property: 'og:image', content: post.coverImage || '' },
  ];
}

export default function BlogPostPage({ loaderData }: Route.ComponentProps) {
  const { post } = loaderData;

  return (
    <div className="bg-bg-color min-h-screen py-10 dark:bg-[#0b0e12]">
      <div className="container max-w-4xl">
        <div className="mb-6">
          <Link to="/blog" className="text-brand text-sm font-semibold hover:underline">
            ← Quay lại danh sách
          </Link>
        </div>
        <article className="border-line rounded-3xl border bg-white p-8 shadow-sm md:p-12 dark:border-white/10 dark:bg-[#171c22]">
          {post.category && (
            <div className="bg-brand-soft text-brand-dark dark:bg-brand-dark/20 dark:text-brand-light mb-4 inline-block rounded-lg px-3 py-1 text-xs font-bold">
              {post.category}
            </div>
          )}
          <h1 className="mb-6 text-3xl font-black md:text-4xl lg:text-5xl dark:text-white">{post.title}</h1>
          <div className="mb-8 flex items-center gap-4 border-b border-gray-100 pb-8 text-sm text-gray-500 dark:border-white/10 dark:text-gray-400">
            <span>Đăng ngày: {post.publishedAt ? new Date(post.publishedAt).toLocaleDateString('vi-VN') : ''}</span>
            <span>•</span>
            <span>{post.viewCount || 0} lượt xem</span>
          </div>

          {post.coverImage && (
            <div className="mb-10 aspect-[21/9] w-full overflow-hidden rounded-2xl bg-gray-100 dark:bg-gray-800">
              <img src={post.coverImage} className="h-full w-full object-cover" alt={post.title} />
            </div>
          )}

          <div className="prose prose-lg dark:prose-invert max-w-none" dangerouslySetInnerHTML={{ __html: post.content }} />
        </article>
      </div>
    </div>
  );
}
