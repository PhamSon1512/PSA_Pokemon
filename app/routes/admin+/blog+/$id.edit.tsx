import type { Route } from './+types/$id.edit';
import type { PostDraft } from '~/components/admin/blog/post-form';
import type { PostActionResult } from '~/components/admin/blog/PostEditor';
import { data, isRouteErrorResponse, Link, useRouteError } from 'react-router';
import { getDb } from '~/.server/db';
import { requireAdminSession } from '~/.server/guard';
import { recordAuditLog } from '~/.server/services/audit-log.service';
import { adminUpdatePost, deletePost, getPostById } from '~/.server/services/post.service';
import { parsePostDraft, postStatusLabel } from '~/components/admin/blog/post-form';
import { PostEditor } from '~/components/admin/blog/PostEditor';
import { Button } from '~/components/ui/button';

export async function loader({ request, context, params }: Route.LoaderArgs) {
  await requireAdminSession(request, context);
  const post = await getPostById(getDb(context), params.id);
  if (!post) throw new Response('Không tìm thấy bài viết', { status: 404, statusText: 'Không tìm thấy bài viết' });
  const draft: PostDraft = {
    title: post.title ?? '',
    slug: post.slug ?? '',
    excerpt: post.excerpt ?? '',
    content: post.content ?? '',
    coverImage: post.coverImage ?? null,
    category: post.category ?? 'NEWS',
    status: post.status,
    seoTitle: post.seoTitle ?? '',
    seoDescription: post.seoDescription ?? '',
  };
  return { id: post.id, draft };
}

export async function action({ request, context, params }: Route.ActionArgs) {
  const { user } = await requireAdminSession(request, context);
  const db = getDb(context);
  const form = await request.formData();
  const intent = String(form.get('intent') ?? 'save');
  const audit = (action: string, summary: string) =>
    recordAuditLog(db as any, {
      actorId: user.id,
      actorEmail: user.email,
      action,
      resource: 'posts',
      resourceId: params.id,
      summary,
      ip: request.headers.get('cf-connecting-ip'),
    });

  if (intent === 'delete') {
    const post = await getPostById(db, params.id);
    if (!post) return data<PostActionResult>({ ok: false, message: 'Bài viết không còn tồn tại' }, { status: 404 });
    await deletePost(db, params.id);
    await audit('POST_DELETED', `Xoá bài viết “${post.title}”`);
    return data<PostActionResult>({ ok: true, deleted: true });
  }

  let draft;
  try {
    draft = parsePostDraft(JSON.parse(String(form.get('payload') ?? '')));
  } catch {
    return data<PostActionResult>({ ok: false, message: 'Dữ liệu gửi lên không hợp lệ' }, { status: 400 });
  }
  const res = await adminUpdatePost(db, params.id, draft);
  if (!res.ok)
    return data<PostActionResult>(
      { ok: false, errors: res.errors, message: res.errors.form || 'Vui lòng sửa các ô báo lỗi' },
      { status: 400 },
    );
  await audit('POST_UPDATED', `Sửa bài viết “${draft.title}” (${postStatusLabel(draft.status)})`);
  return data<PostActionResult>({ ok: true, id: params.id, message: 'Đã lưu thay đổi' });
}

export const meta: Route.MetaFunction = () => [{ title: 'Sửa bài viết — VCA TCG Admin' }];

export default function AdminEditBlogPost({ loaderData }: Route.ComponentProps) {
  const { id, draft } = loaderData;
  return <PostEditor key={id} mode="edit" initial={draft} postId={id} />;
}

export function ErrorBoundary() {
  const error = useRouteError();
  return (
    <div className="mx-auto max-w-md rounded-2xl border border-red-200 bg-red-50 p-6 text-center text-[13px] text-red-700 dark:border-red-500/20 dark:bg-red-500/10 dark:text-red-300">
      <p className="font-semibold">Không mở được bài viết.</p>
      <p className="mt-1 opacity-80">
        {isRouteErrorResponse(error) ? error.statusText || String(error.data) : 'Vui lòng thử lại sau ít phút.'}
      </p>
      <div className="mt-4 flex justify-center gap-2">
        <Button type="button" variant="outline" className="cursor-pointer rounded-xl" onClick={() => window.location.reload()}>
          Tải lại
        </Button>
        <Button asChild className="rounded-xl">
          <Link to="/admin/blog">Về danh sách</Link>
        </Button>
      </div>
    </div>
  );
}
