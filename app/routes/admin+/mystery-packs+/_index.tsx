import type { Route } from './+types/_index';
import type { ActivationTarget } from '~/components/admin/mystery/ActivationConfirm';
import type { PackFormValues } from '~/components/admin/mystery/PackForm';
import { useState } from 'react';
import { isRouteErrorResponse, Link, useNavigate, useRevalidator, useRouteError } from 'react-router';
import { CalendarDays, ExternalLink, Gift, Loader2, Pencil, Plus, Radio, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { getDb } from '~/.server/db';
import { requireAdminSession } from '~/.server/guard';
import { adminListPacks } from '~/.server/services/mystery.service';
import { DataPager, RowActions, usePagedList } from '~/components/admin/kit';
import { ActivationConfirm } from '~/components/admin/mystery/ActivationConfirm';
import { emptyPackValues, PackFormDialog, packToValues } from '~/components/admin/mystery/PackForm';
import { Button } from '~/components/ui/button';
import { ConfirmDialog } from '~/components/ui/confirm-dialog';
import { EmptyBlock, ListSearch, TableShell } from '~/components/ui/list-controls';
import { StatusBadge } from '~/components/ui/status-badge';
import { Switch } from '~/components/ui/switch';
import { apiErrorMessage, http } from '~/lib/http';
import { PACK_STATUS_META, tierPriceRange } from '~/lib/mystery';
import { cn } from '~/lib/utils';
import { formatVnd } from '~/lib/wallet';

export async function loader({ request, context }: Route.LoaderArgs) {
  await requireAdminSession(request, context);
  const rows = await adminListPacks(getDb(context) as any);
  return { rows };
}

export const meta: Route.MetaFunction = () => [{ title: 'Túi mù — VCA TCG Admin' }];

type Row = Awaited<ReturnType<typeof adminListPacks>>[number];
type Pack = Row['pack'];

const STATUS_FILTERS = [
  { key: 'all', label: 'Tất cả' },
  { key: 'ACTIVE', label: 'Đang bán' },
  { key: 'DRAFT', label: 'Bản nháp' },
  { key: 'INACTIVE', label: 'Tạm dừng' },
] as const;

const fmtDate = (d: unknown) =>
  d ? new Date(d as string).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '';

function windowText(p: Pack) {
  if (!p.startsAt && !p.endsAt) return 'Không thời hạn';
  if (p.startsAt && p.endsAt) return `${fmtDate(p.startsAt)} → ${fmtDate(p.endsAt)}`;
  return p.startsAt ? `Từ ${fmtDate(p.startsAt)}` : `Đến ${fmtDate(p.endsAt)}`;
}

/** Why an ACTIVE pack still can't be opened by customers (shown next to the status). */
function saleIssue(r: Row) {
  const p = r.pack;
  if (p.status !== 'ACTIVE') return null;
  const now = Date.now();
  if (p.startsAt && new Date(p.startsAt as any).getTime() > now) return `Chưa tới ngày bán (${fmtDate(p.startsAt)})`;
  if (p.endsAt && new Date(p.endsAt as any).getTime() < now) return 'Đã hết thời gian bán';
  if (p.remainingStock <= 0) return 'Đã bán hết lượt';
  if (Number(r.drawableCount) === 0) return 'Chưa có thẻ quay được';
  return null;
}

export default function AdminMysteryPacksPage({ loaderData }: Route.ComponentProps) {
  const { rows } = loaderData as unknown as { rows: Row[] };
  const navigate = useNavigate();
  const revalidator = useRevalidator();
  const [status, setStatus] = useState<string>('all');
  const [form, setForm] = useState<{ open: boolean; mode: 'create' | 'edit'; row: Row | null; initial: PackFormValues }>({
    open: false,
    mode: 'create',
    row: null,
    initial: emptyPackValues(),
  });
  const [activation, setActivation] = useState<ActivationTarget | null>(null);
  const [deleting, setDeleting] = useState<Pack | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  const active = rows.find((r) => r.pack.status === 'ACTIVE') ?? null;
  const byStatus = status === 'all' ? rows : rows.filter((r) => r.pack.status === status);
  const list = usePagedList(
    byStatus.map((r) => ({ ...r, id: r.pack.id })),
    (r) => [r.pack.name, r.pack.label, r.pack.slug],
    10,
  );

  const openCreate = () => setForm({ open: true, mode: 'create', row: null, initial: emptyPackValues() });
  const openEdit = (r: Row) => setForm({ open: true, mode: 'edit', row: r, initial: packToValues(r.pack, r.tiers) });

  const toggle = (r: Row) => {
    const to = r.pack.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
    if (to === 'ACTIVE' && Number(r.drawableCount) === 0) {
      toast.error(`"${r.pack.name}" chưa có thẻ quay được. Thêm thẻ trước khi mở bán.`, {
        action: { label: 'Thêm thẻ', onClick: () => navigate(`/admin/mystery-packs/${r.pack.id}`) },
      });
      return;
    }
    setActivation({
      pack: r.pack,
      to,
      activeOther: active && active.pack.id !== r.pack.id ? { id: active.pack.id, name: active.pack.name } : null,
    });
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-text-main flex items-center gap-2 text-xl font-bold">
            <Gift className="h-5 w-5" /> Túi mù
          </h1>
          <p className="text-sm text-[#7a8196]">
            Mỗi lúc chỉ bán một đợt. Tỷ lệ khách thấy đúng bằng tỷ lệ dùng để quay, tổng 100%.
          </p>
        </div>
        <Button type="button" onClick={openCreate} className="rounded-xl font-bold">
          <Plus className="mr-1.5 h-4 w-4" /> Tạo đợt túi mù
        </Button>
      </div>

      {/* Which pack is on sale right now */}
      <div
        className={cn(
          'flex flex-wrap items-center gap-3 rounded-2xl border px-4 py-3 text-[13.5px]',
          active
            ? 'border-emerald-200 bg-emerald-50/70 dark:border-emerald-500/30 dark:bg-emerald-500/10'
            : 'border-line bg-[#fafbfd] dark:bg-white/[0.02]',
        )}
      >
        <Radio className={cn('h-4 w-4 shrink-0', active ? 'text-emerald-600' : 'text-[#9aa1b3]')} />
        {active ? (
          <>
            <span className="text-text-main">
              Đang bán: <b>{active.pack.name}</b>
              <span className="ml-2 text-[#5b6478] dark:text-white/60">
                còn {active.pack.remainingStock.toLocaleString('vi-VN')}/{active.pack.totalStock.toLocaleString('vi-VN')} lượt ·{' '}
                {windowText(active.pack)}
              </span>
            </span>
            {saleIssue(active) && <span className="font-semibold text-amber-700 dark:text-amber-400">· {saleIssue(active)}</span>}
            <Link
              to={`/admin/mystery-packs/${active.pack.id}`}
              className="text-vca-700 dark:text-gold-300 ml-auto font-semibold underline-offset-4 hover:underline"
            >
              Xem chi tiết
            </Link>
          </>
        ) : (
          <span className="text-[#5b6478] dark:text-white/70">
            Chưa có đợt nào đang bán. Trang chủ đang hiện “Túi mù mới sắp lên kệ”.
          </span>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <ListSearch value={list.query} onChange={list.setQuery} placeholder="Tìm theo tên hoặc nhãn đợt" />
        <div role="tablist" aria-label="Lọc theo trạng thái" className="flex rounded-xl bg-black/[0.04] p-1 dark:bg-white/5">
          {STATUS_FILTERS.map((f) => {
            const n = f.key === 'all' ? rows.length : rows.filter((r) => r.pack.status === f.key).length;
            return (
              <button
                key={f.key}
                type="button"
                role="tab"
                aria-selected={status === f.key}
                onClick={() => setStatus(f.key)}
                className={cn(
                  'cursor-pointer rounded-lg px-3 py-1.5 text-[13px] font-semibold transition',
                  status === f.key ? 'text-text-main bg-white shadow-xs dark:bg-white/10' : 'hover:text-text-main text-[#6b7287]',
                )}
              >
                {f.label} <span className="ml-0.5 text-[#9aa1b3] tabular-nums">{n}</span>
              </button>
            );
          })}
        </div>
        {revalidator.state === 'loading' && (
          <span className="flex items-center gap-1.5 text-[12.5px] text-[#7a8196]" role="status">
            <Loader2 className="h-3.5 w-3.5 animate-spin" /> Đang cập nhật
          </span>
        )}
      </div>

      {rows.length === 0 ? (
        <EmptyBlock
          icon={<Gift className="h-5 w-5" />}
          title="Chưa có đợt túi mù nào"
          hint="Tạo đợt đầu tiên, thêm thẻ và chỉnh tỷ lệ, rồi bật mở bán."
          action={
            <Button type="button" onClick={openCreate} className="rounded-xl font-bold">
              <Plus className="mr-1.5 h-4 w-4" /> Tạo đợt túi mù
            </Button>
          }
        />
      ) : list.filtered.length === 0 ? (
        <EmptyBlock
          title="Không có đợt nào khớp"
          hint="Thử từ khoá khác hoặc chọn “Tất cả”."
          action={
            <Button
              type="button"
              variant="outline"
              className="rounded-xl"
              onClick={() => {
                list.setQuery('');
                setStatus('all');
              }}
            >
              Xoá bộ lọc
            </Button>
          }
        />
      ) : (
        <TableShell>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[980px] text-[13.5px]">
              <thead className="border-line border-b bg-[#f7f8fb] text-left text-[12px] font-semibold text-[#6b7287] dark:bg-white/[0.03]">
                <tr>
                  <th scope="col" className="w-12 px-4 py-3 text-center">
                    STT
                  </th>
                  <th scope="col" className="px-3 py-3">
                    Đợt túi mù
                  </th>
                  <th scope="col" className="px-3 py-3">
                    Trạng thái
                  </th>
                  <th scope="col" className="px-3 py-3">
                    Gói giá
                  </th>
                  <th scope="col" className="px-3 py-3">
                    Lượt còn lại
                  </th>
                  <th scope="col" className="px-3 py-3 text-right">
                    Thẻ
                  </th>
                  <th scope="col" className="px-3 py-3 text-right">
                    Doanh thu
                  </th>
                  <th scope="col" className="px-3 py-3">
                    Thời gian bán
                  </th>
                  <th scope="col" className="px-3 py-3 text-center">
                    Mở bán
                  </th>
                  <th scope="col" className="w-12 px-2 py-3">
                    <span className="sr-only">Thao tác</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {list.pageItems.map((r, i) => {
                  const p = r.pack;
                  const meta = PACK_STATUS_META[p.status];
                  const range = tierPriceRange(r.tiers);
                  const pct = p.totalStock ? Math.round((p.remainingStock / p.totalStock) * 100) : 0;
                  const issue = saleIssue(r);
                  const isActive = p.status === 'ACTIVE';
                  return (
                    <tr
                      key={p.id}
                      onClick={() => navigate(`/admin/mystery-packs/${p.id}`)}
                      className={cn(
                        'group border-line cursor-pointer border-b transition last:border-0 hover:bg-[#f9fafc] dark:hover:bg-white/[0.03]',
                        isActive && 'bg-emerald-50/40 dark:bg-emerald-500/[0.05]',
                      )}
                    >
                      <td className="px-4 py-3 text-center text-[#7a8196] tabular-nums">{list.offset + i + 1}</td>
                      <td className="px-3 py-3">
                        <div className="flex items-center gap-3">
                          {p.coverImageUrl ? (
                            <img src={p.coverImageUrl} alt="" className="h-10 w-14 shrink-0 rounded-lg object-cover" />
                          ) : (
                            <div className="bg-vca-900 text-gold-300 grid h-10 w-14 shrink-0 place-items-center rounded-lg">
                              <Gift className="h-4 w-4" />
                            </div>
                          )}
                          <div className="min-w-0">
                            {p.label && (
                              <div className="text-gold-700 dark:text-gold-300 truncate text-[10.5px] font-bold tracking-[0.14em] uppercase">
                                {p.label}
                              </div>
                            )}
                            <Link
                              to={`/admin/mystery-packs/${p.id}`}
                              onClick={(e) => e.stopPropagation()}
                              className="text-text-main block max-w-[260px] truncate font-semibold hover:underline"
                            >
                              {p.name}
                            </Link>
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-3">
                        <StatusBadge status={p.status} label={isActive ? 'Đang bán' : meta?.label} tone={meta?.tone} />
                        {issue && <div className="mt-1 text-[11.5px] font-medium text-amber-700 dark:text-amber-400">{issue}</div>}
                      </td>
                      <td className="px-3 py-3 tabular-nums">
                        <div className="text-text-main font-semibold">
                          {range.count > 1 ? `${formatVnd(range.min)} – ${formatVnd(range.max)}` : formatVnd(range.min)}
                        </div>
                        <div className="text-[12px] text-[#7a8196]">{r.tiers.map((t) => `${t.pulls}`).join(' · ')} lượt</div>
                      </td>
                      <td className="px-3 py-3">
                        <div className="tabular-nums">
                          <b className="text-text-main">{p.remainingStock.toLocaleString('vi-VN')}</b>
                          <span className="text-[#7a8196]">/{p.totalStock.toLocaleString('vi-VN')}</span>
                        </div>
                        <div
                          className="mt-1 h-1.5 w-28 overflow-hidden rounded-full bg-black/[0.06] dark:bg-white/10"
                          role="progressbar"
                          aria-label="Lượt còn lại"
                          aria-valuenow={pct}
                          aria-valuemin={0}
                          aria-valuemax={100}
                        >
                          <div
                            className="from-gold-500 to-gold-300 h-full rounded-full bg-gradient-to-r"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </td>
                      <td className="px-3 py-3 text-right tabular-nums">
                        <b className="text-text-main">{Number(r.cardCount)}</b>
                        <div className="text-[11.5px] text-[#7a8196]">{Number(r.drawableCount)} quay được</div>
                      </td>
                      <td className="text-text-main px-3 py-3 text-right font-semibold tabular-nums">
                        {formatVnd(Number(r.revenue))}
                      </td>
                      <td className="px-3 py-3 text-[12.5px] text-[#5b6478] dark:text-white/70">
                        <span className="inline-flex items-center gap-1.5">
                          <CalendarDays className="h-3.5 w-3.5 text-[#9aa1b3]" />
                          {windowText(p)}
                        </span>
                      </td>
                      <td className="px-3 py-3 text-center" onClick={(e) => e.stopPropagation()}>
                        <Switch
                          checked={isActive}
                          onCheckedChange={() => toggle(r)}
                          aria-label={isActive ? `Tạm dừng bán ${p.name}` : `Mở bán ${p.name}`}
                        />
                      </td>
                      <td className="px-2 py-3 text-right">
                        <RowActions
                          actions={[
                            {
                              label: 'Mở chi tiết',
                              icon: <ExternalLink className="h-4 w-4" />,
                              onSelect: () => navigate(`/admin/mystery-packs/${p.id}`),
                            },
                            { label: 'Sửa thông tin', icon: <Pencil className="h-4 w-4" />, onSelect: () => openEdit(r) },
                            {
                              label: 'Xoá đợt',
                              icon: <Trash2 className="h-4 w-4" />,
                              destructive: true,
                              separated: true,
                              onSelect: () => setDeleting(p),
                            },
                          ]}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <DataPager
            page={list.page}
            pageCount={list.pageCount}
            pageSize={list.pageSize}
            shown={list.filtered.length}
            onPage={list.setPage}
            onPageSize={list.setPageSize}
            unit="đợt"
          />
        </TableShell>
      )}

      <PackFormDialog
        open={form.open}
        onOpenChange={(v) => setForm((s) => ({ ...s, open: v }))}
        mode={form.mode}
        initial={form.initial}
        openedCount={form.row?.pack.openedCount ?? 0}
        onSubmit={async (payload) => {
          try {
            if (form.mode === 'create') {
              const res = await http.post<{ id: string }>('/api/admin/mystery-packs', payload);
              toast.success('Đã tạo túi mù. Thêm thẻ để có thể mở bán.');
              setForm((s) => ({ ...s, open: false }));
              navigate(`/admin/mystery-packs/${res.data.id}`);
            } else if (form.row) {
              await http.patch(`/api/admin/mystery-packs/${form.row.pack.id}`, payload);
              toast.success('Đã lưu túi mù');
              setForm((s) => ({ ...s, open: false }));
              revalidator.revalidate();
            }
          } catch (err: any) {
            throw new Error(err?.response?.data?.error || 'Chưa lưu được');
          }
        }}
      />

      <ActivationConfirm target={activation} onClose={() => setActivation(null)} onDone={() => revalidator.revalidate()} />

      <ConfirmDialog
        open={Boolean(deleting)}
        onOpenChange={(v) => !v && !deleteBusy && setDeleting(null)}
        loading={deleteBusy}
        title={`Xoá đợt "${deleting?.name ?? ''}"?`}
        description={
          deleting?.status === 'ACTIVE'
            ? 'Đợt này đang bán: khách sẽ không mở được nữa và trang chủ sẽ trống. Thẻ khách đã trúng và lịch sử vẫn được giữ.'
            : 'Đợt sẽ bị ẩn khỏi danh sách. Thẻ khách đã trúng và lịch sử vẫn được giữ.'
        }
        confirmLabel="Xoá đợt"
        cancelLabel="Huỷ"
        onConfirm={async () => {
          if (!deleting) return;
          setDeleteBusy(true);
          try {
            await http.delete(`/api/admin/mystery-packs/${deleting.id}`);
            toast.success(`Đã xoá "${deleting.name}"`);
            setDeleting(null);
            revalidator.revalidate();
          } catch (err: any) {
            toast.error(apiErrorMessage(err, 'Chưa xoá được, bạn thử lại nhé'));
          } finally {
            setDeleteBusy(false);
          }
        }}
      />
    </div>
  );
}

export function ErrorBoundary() {
  const error = useRouteError();
  const message = isRouteErrorResponse(error)
    ? error.statusText || `Lỗi ${error.status}`
    : error instanceof Error
      ? error.message
      : 'Lỗi không xác định';
  return (
    <div
      className="rounded-2xl border border-red-200 bg-red-50 p-6 text-sm text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300"
      role="alert"
    >
      <p className="font-semibold">Chưa tải được danh sách túi mù</p>
      <p className="mt-1">{message}</p>
      <Button type="button" variant="outline" className="mt-3 rounded-xl" onClick={() => window.location.reload()}>
        Tải lại trang
      </Button>
    </div>
  );
}
