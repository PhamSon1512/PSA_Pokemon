import type { Route } from './+types/_index';
import type { GradingIntentResult } from '~/.server/services/grading.service';
import type { GradingStatusCode } from '~/components/admin/grading/grading-status';
import { useEffect, useState } from 'react';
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
import { AlertCircle, ArrowRightLeft, Ban, Eye, Pencil, Plus, ShieldCheck, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import { getDb } from '~/.server/db';
import { requireAdminSession } from '~/.server/guard';
import { recordAuditLog } from '~/.server/services/audit-log.service';
import { countSubmissionsByStatus, handleGradingAdminIntent, listAdminSubmissionsPaged } from '~/.server/services/grading.service';
import {
  GRADING_CLOSED,
  GRADING_STATUSES,
  gradingStatusLabel,
  gradingStatusTone,
  serviceLevelLabel,
} from '~/components/admin/grading/grading-status';
import { StatusChangeDialog } from '~/components/admin/grading/StatusChangeDialog';
import { DataPager, PAGE_SIZES, RowActions, useDebounced } from '~/components/admin/kit';
import { Button } from '~/components/ui/button';
import { ConfirmDialog } from '~/components/ui/confirm-dialog';
import { EmptyBlock, ListSearch, TableShell } from '~/components/ui/list-controls';
import { StatusBadge } from '~/components/ui/status-badge';
import { cn } from '~/lib/utils';

export async function loader({ request, context }: Route.LoaderArgs) {
  await requireAdminSession(request, context);
  const url = new URL(request.url);
  const sp = url.searchParams;
  const sizeRaw = Number(sp.get('size'));
  const filters = {
    status: sp.get('status') ?? 'all',
    search: sp.get('q') ?? '',
    sla: (sp.get('sla') === 'overdue' ? 'overdue' : '') as 'overdue' | '',
    fee: (['paid', 'unpaid'].includes(sp.get('fee') ?? '') ? sp.get('fee') : '') as 'paid' | 'unpaid' | '',
    page: Math.max(1, Number(sp.get('page')) || 1),
    pageSize: (PAGE_SIZES as readonly number[]).includes(sizeRaw) ? sizeRaw : 20,
  };
  const db = getDb(context);
  const [list, kpi] = await Promise.all([listAdminSubmissionsPaged(db, filters), countSubmissionsByStatus(db)]);
  return { ...list, kpi, filters };
}

export async function action({ request, context }: Route.ActionArgs) {
  const { user } = await requireAdminSession(request, context);
  const db = getDb(context);
  const ip = request.headers.get('cf-connecting-ip');
  const { status, body } = await handleGradingAdminIntent(db, user, await request.formData(), (a) =>
    recordAuditLog(db as any, { actorId: user.id, actorEmail: user.email, resource: 'grading_submissions', ip, ...a }),
  );
  return data<GradingIntentResult>(body, { status });
}

export const meta: Route.MetaFunction = () => [{ title: 'Hồ sơ thẩm định — VCA TCG Admin' }];

type Row = Awaited<ReturnType<typeof loader>>['items'][number];

const KPI_KEYS: { key: string; label: string; status?: GradingStatusCode; overdue?: boolean }[] = [
  { key: 'all', label: 'Tất cả hồ sơ' },
  { key: 'SUBMITTED', label: 'Mới gửi', status: 'SUBMITTED' },
  { key: 'AWAITING_CARDS', label: 'Chờ khách gửi thẻ', status: 'AWAITING_CARDS' },
  { key: 'RECEIVED', label: 'Đã nhận thẻ', status: 'RECEIVED' },
  { key: 'IN_REVIEW', label: 'Đang thẩm định', status: 'IN_REVIEW' },
  { key: 'GRADED', label: 'Chờ cấp chứng nhận', status: 'GRADED' },
  { key: 'NEEDS_INFO', label: 'Cần bổ sung', status: 'NEEDS_INFO' },
  { key: 'overdue', label: 'Quá hạn xử lý', overdue: true },
];

const fmtDate = (v: string | Date | null) =>
  v ? new Date(v).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '—';
const selectCls =
  'h-10 cursor-pointer rounded-xl border border-line bg-white px-3 text-[13px] text-text-main outline-none focus:border-vca-500/50 focus:ring-4 focus:ring-vca-500/10 dark:bg-white/[0.03]';

export default function AdminGradingListPage({ loaderData }: Route.ComponentProps) {
  const { items, total, page, pageSize, kpi, filters } = loaderData as unknown as Awaited<ReturnType<typeof loader>> & {
    items: Row[];
  };
  const navigate = useNavigate();
  const navigation = useNavigation();
  const [params, setParams] = useSearchParams();
  const fetcher = useFetcher<GradingIntentResult>();
  const [search, setSearch] = useState(filters.search);
  const debounced = useDebounced(search, 300);
  const [statusTarget, setStatusTarget] = useState<{ row: Row; preset: GradingStatusCode | null } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Row | null>(null);
  const [dialogError, setDialogError] = useState<string | null>(null);

  const update = (patch: Record<string, string | null>, keepPage = false) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) {
      if (!v || v === 'all') next.delete(k);
      else next.set(k, v);
    }
    if (!keepPage) next.delete('page');
    if (next.toString() !== params.toString()) setParams(next, { preventScrollReset: true, replace: !keepPage });
  };

  useEffect(() => {
    if (debounced.trim() !== filters.search) update({ q: debounced.trim() });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debounced]);

  useEffect(() => {
    if (fetcher.state !== 'idle' || !fetcher.data) return;
    const res = fetcher.data;
    if (res.ok) {
      toast.success(res.message);
      setStatusTarget(null);
      setDeleteTarget(null);
      setDialogError(null);
    } else if (res.intent === 'status' && statusTarget) {
      setDialogError(res.message);
    } else {
      toast.error(res.message);
      setDeleteTarget(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fetcher.state, fetcher.data]);

  const busy = fetcher.state !== 'idle';
  const loading = navigation.state === 'loading' && navigation.location?.pathname === '/admin/grading';
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const offset = (page - 1) * pageSize;
  const nowMs = Date.now();

  const activeChips: { key: string; label: string }[] = [];
  if (filters.status !== 'all') activeChips.push({ key: 'status', label: `Trạng thái: ${gradingStatusLabel(filters.status)}` });
  if (filters.sla) activeChips.push({ key: 'sla', label: 'Quá hạn xử lý' });
  if (filters.fee) activeChips.push({ key: 'fee', label: filters.fee === 'paid' ? 'Đã thu phí' : 'Chưa thu phí' });
  if (filters.search) activeChips.push({ key: 'q', label: `Từ khoá: “${filters.search}”` });
  const resetAll = () => {
    setSearch('');
    setParams(new URLSearchParams(), { preventScrollReset: true });
  };

  const openStatus = (row: Row, preset: GradingStatusCode | null = null) => {
    setDialogError(null);
    setStatusTarget({ row, preset });
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-text-main text-[20px] font-bold">Hồ sơ thẩm định</h1>
          <p className="text-[13px] text-[#7a8196]">Tiếp nhận, chấm điểm và cấp chứng nhận cho thẻ khách gửi.</p>
        </div>
        <Button
          asChild
          className="bg-vca-900 hover:bg-vca-800 dark:bg-gold-400 dark:text-vca-950 rounded-xl font-semibold text-white"
        >
          <Link to="/admin/grading/new">
            <Plus className="mr-1.5 h-4 w-4" /> Tạo hồ sơ thay khách
          </Link>
        </Button>
      </div>

      {/* KPI strip */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 xl:grid-cols-8">
        {KPI_KEYS.map((k) => {
          const value = k.key === 'all' ? kpi.total : k.overdue ? kpi.overdue : (kpi.byStatus[k.key] ?? 0);
          const active = k.overdue
            ? filters.sla === 'overdue'
            : k.key === 'all'
              ? filters.status === 'all' && !filters.sla
              : filters.status === k.key;
          return (
            <button
              key={k.key}
              type="button"
              aria-pressed={active}
              onClick={() =>
                k.overdue ? update({ sla: active ? null : 'overdue' }) : update({ status: k.status ?? null, sla: null })
              }
              className={cn(
                'cursor-pointer rounded-2xl border bg-white px-3.5 py-3 text-left transition dark:bg-[#171c22]',
                active ? 'border-vca-500/60 ring-vca-500/15 ring-2' : 'border-line hover:border-vca-500/30 dark:border-white/10',
              )}
            >
              <p className={cn('text-[22px] font-bold tabular-nums', k.overdue && value > 0 ? 'text-red-600' : 'text-text-main')}>
                {value}
              </p>
              <p className="truncate text-[12px] text-[#7a8196]">{k.label}</p>
            </button>
          );
        })}
      </div>

      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-2">
        <ListSearch value={search} onChange={setSearch} placeholder="Mã hồ sơ, tên khách, SĐT, email…" className="sm:w-[300px]" />
        <label className="sr-only" htmlFor="gr-f-status">
          Lọc trạng thái
        </label>
        <select id="gr-f-status" value={filters.status} onChange={(e) => update({ status: e.target.value })} className={selectCls}>
          <option value="all">Tất cả trạng thái</option>
          {GRADING_STATUSES.map((s) => (
            <option key={s} value={s}>
              {gradingStatusLabel(s)}
            </option>
          ))}
        </select>
        <label className="sr-only" htmlFor="gr-f-fee">
          Lọc phí
        </label>
        <select id="gr-f-fee" value={filters.fee || 'all'} onChange={(e) => update({ fee: e.target.value })} className={selectCls}>
          <option value="all">Mọi tình trạng phí</option>
          <option value="unpaid">Chưa thu phí</option>
          <option value="paid">Đã thu phí</option>
        </select>
        <p className="ml-auto text-[12.5px] text-[#7a8196]" aria-live="polite">
          {total} hồ sơ
        </p>
      </div>
      {activeChips.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          {activeChips.map((c) => (
            <span
              key={c.key}
              className="border-line text-text-main inline-flex items-center gap-1 rounded-full border bg-white py-1 pr-1 pl-3 text-[12.5px] dark:bg-white/[0.03]"
            >
              {c.label}
              <button
                type="button"
                aria-label={`Bỏ lọc ${c.label}`}
                onClick={() => {
                  if (c.key === 'q') setSearch('');
                  update({ [c.key]: null });
                }}
                className="grid h-5 w-5 cursor-pointer place-items-center rounded-full hover:bg-black/5"
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
          <button
            type="button"
            onClick={resetAll}
            className="text-vca-700 dark:text-gold-300 cursor-pointer text-[12.5px] font-medium hover:underline"
          >
            Xoá tất cả bộ lọc
          </button>
        </div>
      )}

      {loading ? (
        <TableShell>
          <div className="divide-line divide-y" aria-busy="true" aria-label="Đang tải danh sách">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="flex items-center gap-4 px-4 py-4">
                <div className="h-3 w-6 animate-pulse rounded bg-black/5 dark:bg-white/10" />
                <div className="h-3 w-40 animate-pulse rounded bg-black/5 dark:bg-white/10" />
                <div className="h-3 flex-1 animate-pulse rounded bg-black/5 dark:bg-white/10" />
                <div className="h-5 w-24 animate-pulse rounded bg-black/5 dark:bg-white/10" />
              </div>
            ))}
          </div>
        </TableShell>
      ) : items.length === 0 ? (
        kpi.total === 0 ? (
          <EmptyBlock
            icon={<ShieldCheck className="h-5 w-5" />}
            title="Chưa có hồ sơ thẩm định nào"
            hint="Hồ sơ khách gửi từ website sẽ hiện ở đây. Bạn cũng có thể tạo hồ sơ thay khách khi khách mang thẻ tới cửa hàng."
            action={
              <Button asChild className="rounded-xl">
                <Link to="/admin/grading/new">
                  <Plus className="mr-1.5 h-4 w-4" /> Tạo hồ sơ thay khách
                </Link>
              </Button>
            }
          />
        ) : (
          <EmptyBlock
            title="Không có hồ sơ phù hợp bộ lọc"
            hint={activeChips.map((c) => c.label).join(' · ')}
            action={
              <Button type="button" variant="outline" onClick={resetAll} className="rounded-xl">
                Xoá bộ lọc
              </Button>
            }
          />
        )
      ) : (
        <TableShell>
          <table className="w-full text-left text-[13.5px]">
            <thead className="border-line border-b bg-[#fafbfd] text-[11.5px] font-semibold tracking-wide text-[#7a8196] uppercase dark:bg-white/[0.03]">
              <tr>
                <th className="w-12 px-4 py-3 text-center">STT</th>
                <th className="px-4 py-3">Mã hồ sơ</th>
                <th className="px-4 py-3">Khách hàng</th>
                <th className="hidden px-4 py-3 md:table-cell">Số thẻ</th>
                <th className="hidden px-4 py-3 lg:table-cell">Gói · Phí</th>
                <th className="hidden px-4 py-3 lg:table-cell">Hạn xử lý</th>
                <th className="px-4 py-3">Trạng thái</th>
                <th className="w-12 px-2 py-3">
                  <span className="sr-only">Thao tác</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-line divide-y">
              {items.map((sub, i) => {
                const overdue =
                  sub.slaDeadline &&
                  new Date(sub.slaDeadline).getTime() < nowMs &&
                  !GRADING_CLOSED.includes(sub.status as GradingStatusCode);
                return (
                  <tr
                    key={sub.id}
                    onClick={() => navigate(`/admin/grading/${sub.id}`)}
                    className="group cursor-pointer transition hover:bg-[#f7f8fb] dark:hover:bg-white/[0.03]"
                  >
                    <td className="px-4 py-3 text-center text-[12.5px] text-[#9aa1b3] tabular-nums">{offset + i + 1}</td>
                    <td className="px-4 py-3">
                      <Link
                        to={`/admin/grading/${sub.id}`}
                        onClick={(e) => e.stopPropagation()}
                        className="text-text-main font-semibold hover:underline"
                      >
                        #{sub.submissionNo}
                      </Link>
                      <p className="text-[12px] text-[#9aa1b3]">Tạo {fmtDate(sub.createdAt)}</p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="text-text-main font-medium">{sub.contactName}</p>
                      <p className="text-[12px] text-[#7a8196]">{sub.contactPhone}</p>
                    </td>
                    <td className="hidden px-4 py-3 md:table-cell">
                      <p className="text-text-main font-medium tabular-nums">{sub.itemCount} thẻ</p>
                      <p className="text-[12px] text-[#9aa1b3]">
                        Đã chấm {sub.gradedCount}/{sub.itemCount}
                      </p>
                    </td>
                    <td className="hidden px-4 py-3 lg:table-cell">
                      <p className="text-text-main tabular-nums">
                        {sub.serviceFee != null ? `${sub.serviceFee.toLocaleString('vi-VN')} ₫` : 'Chưa báo phí'}
                      </p>
                      <p className="text-[12px] text-[#9aa1b3]">
                        {serviceLevelLabel(sub.serviceLevel)} ·{' '}
                        {sub.feePaid ? <span className="text-emerald-600">Đã thu</span> : 'Chưa thu'}
                      </p>
                    </td>
                    <td className="hidden px-4 py-3 text-[12.5px] lg:table-cell">
                      {overdue ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2 py-0.5 font-semibold text-red-700 dark:bg-red-500/10 dark:text-red-300">
                          <AlertCircle className="h-3 w-3" /> Quá hạn {fmtDate(sub.slaDeadline)}
                        </span>
                      ) : (
                        <span className="text-[#4b5164] tabular-nums dark:text-gray-300">{fmtDate(sub.slaDeadline)}</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge
                        status={sub.status}
                        label={gradingStatusLabel(sub.status)}
                        tone={gradingStatusTone(sub.status)}
                      />
                    </td>
                    <td className="px-2 py-3 text-right" onClick={(e) => e.stopPropagation()}>
                      <RowActions
                        label={`Thao tác cho hồ sơ ${sub.submissionNo}`}
                        actions={[
                          {
                            label: 'Xem chi tiết',
                            icon: <Eye className="h-4 w-4" />,
                            onSelect: () => navigate(`/admin/grading/${sub.id}`),
                          },
                          {
                            label: 'Sửa hồ sơ',
                            icon: <Pencil className="h-4 w-4" />,
                            onSelect: () => navigate(`/admin/grading/${sub.id}/edit`),
                          },
                          {
                            label: 'Đổi trạng thái…',
                            icon: <ArrowRightLeft className="h-4 w-4" />,
                            onSelect: () => openStatus(sub),
                          },
                          ...(sub.status !== 'CANCELLED'
                            ? [
                                {
                                  label: 'Huỷ hồ sơ…',
                                  icon: <Ban className="h-4 w-4" />,
                                  separated: true,
                                  destructive: true,
                                  onSelect: () => openStatus(sub, 'CANCELLED'),
                                },
                              ]
                            : []),
                          {
                            label: 'Xoá hồ sơ',
                            icon: <Trash2 className="h-4 w-4" />,
                            destructive: true,
                            separated: sub.status === 'CANCELLED',
                            onSelect: () => setDeleteTarget(sub),
                          },
                        ]}
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <DataPager
            page={page}
            pageCount={pageCount}
            pageSize={pageSize}
            shown={total}
            onPage={(p) => update({ page: p > 1 ? String(p) : null }, true)}
            onPageSize={(n) => update({ size: n === 20 ? null : String(n) })}
            unit="hồ sơ"
          />
        </TableShell>
      )}

      <StatusChangeDialog
        open={!!statusTarget}
        onOpenChange={(o) => !o && setStatusTarget(null)}
        submissionNo={statusTarget?.row.submissionNo ?? ''}
        current={statusTarget?.row.status ?? 'DRAFT'}
        preset={statusTarget?.preset}
        trackingCode={statusTarget?.row.trackingCode}
        ungradedCount={statusTarget ? statusTarget.row.itemCount - statusTarget.row.gradedCount : 0}
        busy={busy}
        serverError={dialogError}
        onSubmit={(v) => statusTarget && fetcher.submit({ intent: 'status', id: statusTarget.row.id, ...v }, { method: 'post' })}
      />

      <ConfirmDialog
        open={!!deleteTarget}
        onOpenChange={(o) => !o && !busy && setDeleteTarget(null)}
        title={`Xoá hồ sơ #${deleteTarget?.submissionNo ?? ''}?`}
        description={`Hồ sơ của ${deleteTarget?.contactName ?? ''} (${deleteTarget?.itemCount ?? 0} thẻ) sẽ biến mất khỏi danh sách và khỏi tài khoản của khách. Mã chứng nhận đã cấp (nếu có) vẫn tra cứu được. Nếu chỉ muốn dừng xử lý, hãy chọn “Huỷ hồ sơ”.`}
        confirmLabel="Xoá hồ sơ"
        cancelLabel="Giữ lại"
        loading={busy}
        onConfirm={() => {
          if (deleteTarget) void fetcher.submit({ intent: 'delete', id: deleteTarget.id }, { method: 'post' });
        }}
      />
    </div>
  );
}

export function ErrorBoundary() {
  const error = useRouteError();
  return (
    <div className="mx-auto max-w-md rounded-2xl border border-red-200 bg-red-50 p-6 text-center text-[13px] text-red-700 dark:border-red-500/20 dark:bg-red-500/10 dark:text-red-300">
      <p className="font-semibold">Không tải được danh sách hồ sơ.</p>
      <p className="mt-1 opacity-80">
        {isRouteErrorResponse(error) ? error.statusText || String(error.data) : 'Vui lòng thử lại sau ít phút.'}
      </p>
      <Button type="button" variant="outline" className="mt-4 cursor-pointer rounded-xl" onClick={() => window.location.reload()}>
        Tải lại
      </Button>
    </div>
  );
}
