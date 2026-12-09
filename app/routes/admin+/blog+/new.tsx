import type { Route } from './+types/new';
import type { PostActionResult } from '~/components/admin/blog/PostEditor';
import { data } from 'react-router';
import { getDb } from '~/.server/db';
import { requireAdminSession } from '~/.server/guard';
import { recordAuditLog } from '~/.server/services/audit-log.service';
import { adminCreatePost } from '~/.server/services/post.service';
import { EMPTY_POST, parsePostDraft, postStatusLabel } from '~/components/admin/blog/post-form';
import { PostEditor } from '~/components/admin/blog/PostEditor';

export async function loader({ request, context }: Route.LoaderArgs) {
  await requireAdminSession(request, context);
  return {};
}

export async function action({ request, context }: Route.ActionArgs) {
  const { user } = await requireAdminSession(request, context);
  const form = await request.formData();
  let draft;
  try {
    draft = parsePostDraft(JSON.parse(String(form.get('payload') ?? '')));
  } catch {
    return data<PostActionResult>({ ok: false, message: 'Dữ liệu gửi lên không hợp lệ' }, { status: 400 });
  }
  const db = getDb(context);
  const res = await adminCreatePost(db, draft, user.id);
  if (!res.ok)
    return data<PostActionResult>({ ok: false, errors: res.errors, message: 'Vui lòng sửa các ô báo lỗi' }, { status: 400 });
  await recordAuditLog(db as any, {
    actorId: user.id,
    actorEmail: user.email,
    action: 'POST_CREATED',
    resource: 'posts',
    resourceId: res.id,
    summary: `Tạo bài viết “${draft.title}” (${postStatusLabel(draft.status)})`,
    ip: request.headers.get('cf-connecting-ip'),
  });
  return data<PostActionResult>({
    ok: true,
    id: res.id,
    message: draft.status === 'PUBLISHED' ? 'Đã tạo và xuất bản bài viết' : 'Đã lưu bài viết',
  });
}

export const meta: Route.MetaFunction = () => [{ title: 'Viết bài mới — VCA TCG Admin' }];

export default function AdminNewBlogPost() {
  return <PostEditor mode="create" initial={EMPTY_POST} />;
}
