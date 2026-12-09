import type { Route } from './+types/_index';
import type { PostStatus } from '~/components/admin/blog/post-form';
import { useEffect, useMemo, useState } from 'react';
import {
  data,
  isRouteErrorResponse,
  Link,
  useFetcher,
  useNavigate,
  useNavigation,
  useRouteError,
  useSearchParams,
} from 'react-router';
import { Eye, EyeOff, FileText, ImageIcon, Pencil, Plus, Send, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { getDb } from '~/.server/db';
import { requireAdminSession } from '~/.server/guard';
import { recordAuditLog } from '~/.server/services/audit-log.service';
import { deletePost, getPostById, listAdminPostsWithAuthor, setPostStatus } from '~/.server/services/post.service';
import { POST_STATUSES, postCategoryLabel, postStatusLabel, postStatusTone } from '~/components/admin/blog/post-form';
import { DataPager, RowActions, useDebounced, usePagedList } from '~/components/admin/kit';
import { Button } from '~/components/ui/button';
import { ConfirmDialog } from '~/components/ui/confirm-dialog';
import { EmptyBlock, ListSearch, TableShell } from '~/components/ui/list-controls';
import { StatusBadge } from '~/components/ui/status-badge';
import { cn } from '~/lib/utils';

export async function loader({ request, context }: Route.LoaderArgs) {
  await requireAdminSession(request, context);
  const posts = await listAdminPostsWithAuthor(getDb(context));
  return { posts };
}

type ListActionResult = { ok: boolean; message: string };

export async function action({ request, context }: Route.ActionArgs) {
  const { user } = await requireAdminSession(request, context);
  const db = getDb(context);
  const form = await request.formData();
  const intent = String(form.get('intent') ?? '');
  const id = String(form.get('id') ?? '');
  const post = id ? await getPostById(db, id) : null;
  if (!post) return data<ListActionResult>({ ok: false, message: 'Bài viết không còn tồn tại' }, { status: 404 });
  const audit = (action: string, summary: string) =>
    recordAuditLog(db as any, {
      actorId: user.id,
      actorEmail: user.email,
      action,
      resource: 'posts',
      resourceId: id,
      summary,
      ip: request.headers.get('cf-connecting-ip'),
    });

  if (intent === 'delete') {
    await deletePost(db, id);
    await audit('POST_DELETED', `Xoá bài viết “${post.title}”`);
    return data<ListActionResult>({ ok: true, message: `Đã xoá bài “${post.title}”` });
  }
  if (intent === 'status') {
    const status = String(form.get('status') ?? '') as PostStatus;
    if (!POST_STATUSES.includes(status))
      return data<ListActionResult>({ ok: false, message: 'Trạng thái không hợp lệ' }, { status: 400 });
    try {
      await setPostStatus(db, id, status);
    } catch (e: any) {
      return data<ListActionResult>({ ok: false, message: e?.message || 'Không đổi được trạng thái' }, { status: 400 });
    }
    await audit('POST_STATUS_CHANGED', `Bài “${post.title}”: ${postStatusLabel(post.status)} → ${postStatusLabel(status)}`);
    return data<ListActionResult>({
      ok: true,
      message: status === 'PUBLISHED' ? `Đã xuất bản “${post.title}”` : `Đã ẩn “${post.title}” khỏi trang Tin tức`,
    });
  }
  return data<ListActionResult>({ ok: false, message: 'Thao tác không hợp lệ' }, { status: 400 });
}

export const meta: Route.MetaFunction = () => [{ title: 'Bài viết — VCA TCG Admin' }];

type Row = Awaited<ReturnType<typeof loader>>['posts'][number];

const fmtDate = (v: string | Date | null) =>
  v ? new Date(v).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '—';

export default function AdminBlogList({ loaderData }: Route.ComponentProps) {
  const posts = loaderData.posts as unknown as Row[];
  const navigate = useNavigate();
  const navigation = useNavigation();
  const fetcher = useFetcher<ListActionResult>();
  const [params, setParams] = useSearchParams();
  const status = (params.get('status') ?? 'all') as PostStatus | 'all';
  const [search, setSearch] = useState(params.get('q') ?? '');
  const debounced = useDebounced(search, 300);
  const [toDelete, setToDelete] = useState<Row | null>(null);

  const counts = useMemo(() => {
    const c: Record<string, number> = { all: posts.length };
    for (const p of posts) c[p.status] = (c[p.status] ?? 0) + 1;
    return c;
  }, [posts]);
  const byStatus = useMemo(() => (status === 'all' ? posts : posts.filter((p) => p.status === status)), [posts, status]);
  const list = usePagedList(byStatus, (p) => [p.title, p.slug, p.author, p.excerpt, postCategoryLabel(p.category)], 10);

  // Debounced search → list + URL (replace, so Back still leaves the page).
  useEffect(() => {
    list.setQuery(debounced);
    const next = new URLSearchParams(params);
    if (debounced.trim()) next.set('q', debounced.trim());
    else next.delete('q');
    if (next.toString() !== params.toString()) setParams(next, { replace: true, preventScrollReset: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debounced]);

  const setStatus = (s: string) => {
    const next = new URLSearchParams(params);
    if (s === 'all') next.delete('status');
    else next.set('status', s);
    setParams(next, { replace: true, preventScrollReset: true });
    list.setPage(1);
  };

  useEffect(() => {
    if (fetcher.state !== 'idle' || !fetcher.data) return;
    if (fetcher.data.ok) toast.success(fetcher.data.message);
    else toast.error(fetcher.data.message);
    setToDelete(null);
  }, [fetcher.state, fetcher.data]);

  const busy = fetcher.state !== 'idle';
  const submit = (fields: Record<string, string>) => fetcher.submit(fields, { method: 'post' });
  const resetFilters = () => {
    setSearch('');
    setStatus('all');
  };
  const filtersActive = status !== 'all' || !!debounced.trim();

  const tabs: { value: string; label: string }[] = [
    { value: 'all', label: 'Tất cả' },
    ...POST_STATUSES.map((s) => ({ value: s, label: postStatusLabel(s) })),
  ];

  return (
    <div className={cn('space-y-5 transition-opacity', navigation.state === 'loading' && 'opacity-70')}>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-text-main text-[20px] font-bold">Bài viết</h1>
          <p className="text-[13px] text-[#7a8196]">Tin tức, hướng dẫn và đánh giá hiển thị ở trang Tin tức của cửa hàng.</p>
        </div>
        <Button
          asChild
          className="bg-vca-900 hover:bg-vca-800 dark:bg-gold-400 dark:text-vca-950 rounded-xl font-semibold text-white"
        >
          <Link to="/admin/blog/new">
            <Plus className="mr-1.5 h-4 w-4" /> Viết bài mới
          </Link>
        </Button>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Lọc theo trạng thái"
          className="border-line flex flex-wrap gap-1 rounded-xl border bg-white p-1 dark:bg-white/[0.03]"
        >
          {tabs.map((t) => (
            <button
              key={t.value}
              type="button"
              role="tab"
              aria-selected={status === t.value}
              onClick={() => setStatus(t.value)}
              className={cn(
                'cursor-pointer rounded-lg px-3 py-1.5 text-[13px] font-medium transition',
                status === t.value
                  ? 'bg-vca-900 dark:bg-gold-400 dark:text-vca-950 text-white'
                  : 'text-[#6b7287] hover:bg-black/5 dark:hover:bg-white/10',
              )}
            >
              {t.label} <span className="ml-1 tabular-nums opacity-70">{counts[t.value] ?? 0}</span>
            </button>
          ))}
        </div>
        <ListSearch value={search} onChange={setSearch} placeholder="Tìm theo tiêu đề, tác giả, đường dẫn…" />
      </div>
      <p className="sr-only" aria-live="polite">
        {list.filtered.length} bài viết
      </p>

      {posts.length === 0 ? (
        <EmptyBlock
          icon={<FileText className="h-5 w-5" />}
          title="Chưa có bài viết nào"
          hint="Bài viết bạn tạo sẽ hiện ở đây. Bài “Đã xuất bản” hiển thị cho khách ở trang Tin tức."
          action={
            <Button asChild className="rounded-xl">
              <Link to="/admin/blog/new">
                <Plus className="mr-1.5 h-4 w-4" /> Viết bài đầu tiên
              </Link>
            </Button>
          }
        />
      ) : list.filtered.length === 0 ? (
        <EmptyBlock
          title="Không có bài viết phù hợp"
          hint={`Không tìm thấy bài nào${debounced.trim() ? ` khớp “${debounced.trim()}”` : ''}${status !== 'all' ? ` ở trạng thái “${postStatusLabel(status)}”` : ''}.`}
          action={
            filtersActive ? (
              <Button type="button" variant="outline" onClick={resetFilters} className="rounded-xl">
                Xoá bộ lọc
              </Button>
            ) : undefined
          }
        />
      ) : (
        <TableShell>
          <table className="w-full text-left text-[13.5px]">
            <thead className="border-line border-b bg-[#fafbfd] text-[11.5px] font-semibold tracking-wide text-[#7a8196] uppercase dark:bg-white/[0.03]">
              <tr>
                <th className="w-12 px-4 py-3 text-center">STT</th>
                <th className="px-4 py-3">Bài viết</th>
                <th className="hidden px-4 py-3 lg:table-cell">Tác giả</th>
                <th className="px-4 py-3">Trạng thái</th>
                <th className="hidden px-4 py-3 md:table-cell">Ngày xuất bản</th>
                <th className="w-12 px-2 py-3">
                  <span className="sr-only">Thao tác</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-line divide-y">
              {list.pageItems.map((p, i) => (
                <tr
                  key={p.id}
                  onClick={() => navigate(`/admin/blog/${p.id}/edit`)}
                  className="group cursor-pointer transition hover:bg-[#f7f8fb] dark:hover:bg-white/[0.03]"
                >
                  <td className="px-4 py-3 text-center text-[12.5px] text-[#9aa1b3] tabular-nums">{list.offset + i + 1}</td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-3">
                      <div className="border-line h-12 w-20 shrink-0 overflow-hidden rounded-lg border bg-[#f3f4f8] dark:bg-white/5">
                        {p.coverImage ? (
                          <img src={p.coverImage} alt="" loading="lazy" className="h-full w-full object-cover" />
                        ) : (
                          <div className="grid h-full w-full place-items-center text-[#b4b9c7]">
                            <ImageIcon className="h-4 w-4" />
                          </div>
                        )}
                      </div>
                      <div className="min-w-0">
                        <Link
                          to={`/admin/blog/${p.id}/edit`}
                          onClick={(e) => e.stopPropagation()}
                          className="text-text-main line-clamp-2 font-semibold hover:underline"
                          title={p.title}
                        >
                          {p.title}
                        </Link>
                        <p className="truncate text-[12px] text-[#9aa1b3]">
                          {postCategoryLabel(p.category)} · /blog/{p.slug}
                        </p>
                      </div>
                    </div>
                  </td>
                  <td className="hidden px-4 py-3 text-[#4b5164] lg:table-cell dark:text-gray-300">{p.author ?? '—'}</td>
                  <td className="px-4 py-3">
                    <StatusBadge status={p.status} label={postStatusLabel(p.status)} tone={postStatusTone(p.status)} />
                  </td>
                  <td className="hidden px-4 py-3 text-[#4b5164] tabular-nums md:table-cell dark:text-gray-300">
                    {p.status === 'PUBLISHED' || p.publishedAt ? fmtDate(p.publishedAt) : '—'}
                  </td>
                  <td className="px-2 py-3 text-right" onClick={(e) => e.stopPropagation()}>
                    <RowActions
                      label={`Thao tác cho bài ${p.title}`}
                      actions={[
                        ...(p.status === 'PUBLISHED'
                          ? [
                              {
                                label: 'Xem trên trang',
                                icon: <Eye className="h-4 w-4" />,
                                onSelect: () => window.open(`/blog/${p.slug}`, '_blank', 'noopener'),
                              },
                            ]
                          : []),
                        {
                          label: 'Sửa bài viết',
                          icon: <Pencil className="h-4 w-4" />,
                          onSelect: () => navigate(`/admin/blog/${p.id}/edit`),
                        },
                        p.status === 'PUBLISHED'
                          ? {
                              label: 'Ẩn khỏi trang Tin tức',
                              icon: <EyeOff className="h-4 w-4" />,
                              disabled: busy,
                              onSelect: () => submit({ intent: 'status', id: p.id, status: 'ARCHIVED' }),
                            }
                          : {
                              label: 'Xuất bản',
                              icon: <Send className="h-4 w-4" />,
                              disabled: busy,
                              onSelect: () => submit({ intent: 'status', id: p.id, status: 'PUBLISHED' }),
                            },
                        {
                          label: 'Xoá bài viết',
                          icon: <Trash2 className="h-4 w-4" />,
                          destructive: true,
                          separated: true,
                          onSelect: () => setToDelete(p),
                        },
                      ]}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <DataPager
            page={list.page}
            pageCount={list.pageCount}
            pageSize={list.pageSize}
            shown={list.filtered.length}
            onPage={list.setPage}
            onPageSize={list.setPageSize}
            unit="bài viết"
          />
        </TableShell>
      )}

      <ConfirmDialog
        open={!!toDelete}
        onOpenChange={(o) => !o && !busy && setToDelete(null)}
        title={`Xoá bài viết “${toDelete?.title ?? ''}”?`}
        description="Bài viết sẽ bị xoá hẳn và gỡ khỏi trang Tin tức. Không thể khôi phục. Nếu chỉ muốn tạm gỡ, hãy chọn “Ẩn khỏi trang Tin tức”."
        confirmLabel="Xoá bài viết"
        cancelLabel="Giữ lại"
        loading={busy}
        onConfirm={() => {
          if (toDelete) void submit({ intent: 'delete', id: toDelete.id });
        }}
      />
    </div>
  );
}

export function ErrorBoundary() {
  const error = useRouteError();
  return (
    <div className="mx-auto max-w-md rounded-2xl border border-red-200 bg-red-50 p-6 text-center text-[13px] text-red-700 dark:border-red-500/20 dark:bg-red-500/10 dark:text-red-300">
      <p className="font-semibold">Không tải được danh sách bài viết.</p>
      <p className="mt-1 opacity-80">
        {isRouteErrorResponse(error) ? error.statusText || String(error.data) : 'Vui lòng thử lại sau ít phút.'}
      </p>
      <Button type="button" variant="outline" className="mt-4 cursor-pointer rounded-xl" onClick={() => window.location.reload()}>
        Tải lại
      </Button>
    </div>
  );
}
