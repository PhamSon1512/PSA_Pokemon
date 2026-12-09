import type { Route } from './+types/_index';
import type { DeliveryStatus } from '~/.server/services/delivery-admin.service';
import type { OpsActionResult } from '~/components/admin/ops/action-result';
import type { DeliveryDetail } from '~/components/admin/ops/delivery-ui';
import { useEffect, useState } from 'react';
import { data, useSearchParams } from 'react-router';
import { Eye, Pencil, Plus, RefreshCw, Trash2, Truck, XCircle } from 'lucide-react';
import { toast } from 'sonner';
import { getDb } from '~/.server/db';
import { requireAdminSession } from '~/.server/guard';
import {
  adminCancelDelivery,
  adminCreateDelivery,
  adminDeleteDelivery,
  adminEditDelivery,
  adminSetDeliveryStatus,
  getDeliveryAdmin,
  listDeliveriesAdmin,
} from '~/.server/services/delivery-admin.service';
import { BulkBar, DataPager, RowActions, SelectBox } from '~/components/admin/kit';
import { errorMessage, opsFail, opsOk } from '~/components/admin/ops/action-result';
import {
  CardThumb,
  DELIVERY_STATUSES,
  DeliveryDetailSheet,
  DeliveryFormSheet,
  DeliveryStatusDialog,
} from '~/components/admin/ops/delivery-ui';
import {
  FilterChips,
  fmtDateTime,
  KpiStrip,
  NoRows,
  OpsHeader,
  OpsRouteError,
  OpsToolbar,
  SkeletonRows,
  td,
  th,
  useListLoading,
  useOpsAction,
  useUrlList,
} from '~/components/admin/ops/ops-ui';
import { Button } from '~/components/ui/button';
import { ConfirmDialog } from '~/components/ui/confirm-dialog';
import { EmptyBlock } from '~/components/ui/list-controls';
import { StatusBadge } from '~/components/ui/status-badge';
import { DELIVERY_STATUS_META } from '~/lib/mystery';
import { cn } from '~/lib/utils';
import { formatVnd } from '~/lib/wallet';

export async function loader({ request, context }: Route.LoaderArgs) {
  const { headers } = await requireAdminSession(request, context);
  const url = new URL(request.url);
  const db = getDb(context) as any;
  const viewId = url.searchParams.get('view');
  const [list, detail] = await Promise.all([
    listDeliveriesAdmin(db, {
      status: url.searchParams.get('status') ?? 'all',
      q: (url.searchParams.get('q') ?? '').slice(0, 80),
      page: Number(url.searchParams.get('page')) || 1,
      size: Number(url.searchParams.get('size')) || 20,
    }),
    viewId ? getDeliveryAdmin(db, viewId).catch(() => null) : Promise.resolve(null),
  ]);
  return data({ ...list, detail }, headers ? { headers } : undefined);
}

export async function action({ request, context }: Route.ActionArgs): Promise<OpsActionResult> {
  const { user } = await requireAdminSession(request, context);
  const db = getDb(context) as any;
  const actor = { id: user.id, email: user.email, ip: request.headers.get('cf-connecting-ip') };
  let body: any;
  try {
    body = await request.json();
  } catch {
    return opsFail('Dữ liệu gửi lên không hợp lệ');
  }
  try {
    switch (body.intent) {
      case 'create': {
        const r: any = await adminCreateDelivery(db, actor, body);
        if (r.errors) return opsFail('Vui lòng sửa các ô báo lỗi', r.errors);
        return opsOk(`Đã tạo đơn giao ${r.requestNo}`, { id: r.id });
      }
      case 'edit': {
        const r: any = await adminEditDelivery(db, actor, String(body.id), body);
        if (r.errors) return opsFail('Vui lòng sửa các ô báo lỗi', r.errors);
        return opsOk('Đã lưu thay đổi đơn giao', { id: body.id });
      }
      case 'status': {
        await adminSetDeliveryStatus(db, actor, String(body.id), body);
        return opsOk(
          body.status === 'CANCELLED'
            ? 'Đã hủy đơn, thẻ đã trả về bộ sưu tập của khách'
            : `Đã chuyển sang "${DELIVERY_STATUS_META[body.status]?.label}"`,
        );
      }
      case 'bulkStatus': {
        const ids: string[] = Array.isArray(body.ids) ? body.ids.slice(0, 100) : [];
        const status = String(body.status) as DeliveryStatus;
        if (!ids.length) return opsFail('Chưa chọn đơn nào');
        if (status === 'CANCELLED') return opsFail('Hủy đơn cần lý do riêng cho từng đơn, vui lòng hủy từng đơn');
        const failed: { id: string; reason: string }[] = [];
        let done = 0;
        for (const id of ids) {
          try {
            await adminSetDeliveryStatus(db, actor, id, { status });
            done++;
          } catch (err) {
            failed.push({ id, reason: errorMessage(err) });
          }
        }
        const label = DELIVERY_STATUS_META[status]?.label;
        if (done === 0) return { ok: false, message: `Không đổi được đơn nào: ${failed[0]?.reason ?? ''}`, failed };
        return opsOk(
          failed.length
            ? `Đã chuyển ${done} đơn sang "${label}", ${failed.length} đơn bị bỏ qua (${failed[0].reason})`
            : `Đã chuyển ${done} đơn sang "${label}"`,
          { done, failed },
        );
      }
      case 'cancel': {
        await adminCancelDelivery(db, actor, String(body.id), String(body.reason ?? ''));
        return opsOk('Đã hủy đơn, thẻ đã trả về bộ sưu tập và phí giao đã hoàn vào ví khách');
      }
      case 'delete': {
        await adminDeleteDelivery(db, actor, String(body.id));
        return opsOk('Đã xóa vĩnh viễn đơn giao đã hủy');
      }
      default:
        return opsFail('Thao tác không được hỗ trợ');
    }
  } catch (err) {
    return opsFail(errorMessage(err));
  }
}

export const meta: Route.MetaFunction = () => [{ title: 'Đơn giao thẻ — VCA TCG Admin' }];

export function ErrorBoundary() {
  return <OpsRouteError title="Đơn giao thẻ" />;
}

type Row = Route.ComponentProps['loaderData']['items'][number];

export default function AdminDeliveriesPage({ loaderData }: Route.ComponentProps) {
  const { items, total, counts, feeTotal, detail } = loaderData as typeof loaderData & { detail: DeliveryDetail | null };
  const list = useUrlList();
  const loading = useListLoading();
  const { run, busy } = useOpsAction();
  const [params, setParams] = useSearchParams();
  const viewId = params.get('view');

  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<DeliveryDetail | null>(null);
  const [statusFor, setStatusFor] = useState<Row | DeliveryDetail | null>(null);
  const [bulkStatusOpen, setBulkStatusOpen] = useState(false);
  const [cancelFor, setCancelFor] = useState<Row | DeliveryDetail | null>(null);
  const [deleteFor, setDeleteFor] = useState<Row | DeliveryDetail | null>(null);

  // Selections only make sense for rows on screen.
  useEffect(() => {
    const ids = new Set(items.map((i) => i.id));
    setSelected((prev) => new Set([...prev].filter((id) => ids.has(id))));
  }, [items]);

  const openView = (id: string | null) =>
    setParams(
      (prev) => {
        const p = new URLSearchParams(prev);
        if (id) p.set('view', id);
        else p.delete('view');
        return p;
      },
      { preventScrollReset: true },
    );

  const all = Object.values(counts).reduce((a, b) => a + b, 0);
  const pageCount = Math.max(1, Math.ceil(total / list.size));
  const allOnPage = items.length > 0 && items.every((i) => selected.has(i.id));
  const someOnPage = items.some((i) => selected.has(i.id));
  const colCount = 9;

  const kpi = (key: string, label: string, value: number, tone: any, sub?: string) => ({
    key,
    label,
    value: value.toLocaleString('vi-VN'),
    tone,
    sub,
    active: list.status === key,
    onClick: () => list.setStatus(list.status === key ? 'all' : key),
  });

  const statusDesc = (r: Row | DeliveryDetail) =>
    `Hiện tại: ${DELIVERY_STATUS_META[r.status]?.label}. Khách sẽ nhận được thông báo.`;

  return (
    <div className="space-y-5">
      <OpsHeader
        icon={<Truck className="h-5 w-5" />}
        title="Đơn giao thẻ"
        description="Thẻ khách trúng từ túi mù được gửi về nhà. Hủy đơn sẽ trả thẻ về bộ sưu tập của khách và hoàn phí giao vào ví."
        actions={
          <Button
            type="button"
            onClick={() => {
              setEditing(null);
              setFormOpen(true);
            }}
          >
            <Plus className="mr-1.5 h-4 w-4" /> Tạo đơn giao
          </Button>
        }
      />

      <KpiStrip
        items={[
          {
            key: 'all',
            label: 'Tất cả đơn',
            value: all.toLocaleString('vi-VN'),
            tone: 'brand',
            sub: `Phí giao đã thu ${formatVnd(feeTotal)}`,
            active: list.status === 'all',
            onClick: () => list.setStatus('all'),
          },
          kpi('PENDING', 'Chờ xử lý', counts.PENDING ?? 0, 'warning'),
          kpi('processing', 'Đang chuẩn bị', (counts.CONFIRMED ?? 0) + (counts.PACKING ?? 0), 'info', 'Đã xác nhận + đóng gói'),
          kpi('SHIPPED', 'Đang giao', counts.SHIPPED ?? 0, 'info'),
          kpi('DELIVERED', 'Đã giao', counts.DELIVERED ?? 0, 'success'),
          kpi('CANCELLED', 'Đã hủy', counts.CANCELLED ?? 0, 'neutral'),
        ]}
      />

      <section className="border-line overflow-hidden rounded-2xl border bg-white dark:border-white/10 dark:bg-[#171c22]">
        <OpsToolbar
          search={list.search}
          onSearch={list.setSearch}
          placeholder="Mã đơn, tên, SĐT, email, mã vận đơn…"
          filters={
            <select
              aria-label="Lọc theo trạng thái"
              value={list.status}
              onChange={(e) => list.setStatus(e.target.value)}
              className="border-line h-10 cursor-pointer rounded-xl border bg-white px-3 text-[13px] dark:bg-white/[0.03]"
            >
              <option value="all">Mọi trạng thái</option>
              <option value="processing">Đang chuẩn bị (xác nhận + đóng gói)</option>
              {DELIVERY_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {DELIVERY_STATUS_META[s].label}
                </option>
              ))}
            </select>
          }
          resultText={`${total.toLocaleString('vi-VN')} đơn`}
        />
        <FilterChips
          chips={[
            ...(list.q ? [{ label: `Từ khóa: "${list.q}"`, onRemove: () => list.setSearch('') }] : []),
            ...(list.status !== 'all'
              ? [
                  {
                    label: `Trạng thái: ${list.status === 'processing' ? 'Đang chuẩn bị' : DELIVERY_STATUS_META[list.status]?.label}`,
                    onRemove: () => list.setStatus('all'),
                  },
                ]
              : []),
          ]}
          onReset={list.reset}
        />
        {selected.size > 0 && (
          <div className="px-4 pt-3">
            <BulkBar count={selected.size} onClear={() => setSelected(new Set())}>
              <Button type="button" size="sm" onClick={() => setBulkStatusOpen(true)}>
                <RefreshCw className="mr-1.5 h-3.5 w-3.5" /> Đổi trạng thái {selected.size} đơn
              </Button>
            </BulkBar>
          </div>
        )}
        <div className="overflow-x-auto">
          <table className="w-full text-[13px]">
            <thead className="bg-[#fafbfd] dark:bg-white/[0.02]">
              <tr>
                <th className={cn(th, 'w-10')}>
                  <SelectBox
                    checked={allOnPage}
                    indeterminate={someOnPage}
                    onChange={() => setSelected(allOnPage ? new Set() : new Set(items.map((i) => i.id)))}
                    label="Chọn tất cả đơn trên trang này"
                  />
                </th>
                <th className={cn(th, 'w-12')}>STT</th>
                <th className={th}>Mã đơn</th>
                <th className={th}>Khách hàng</th>
                <th className={cn(th, 'hidden lg:table-cell')}>Người nhận</th>
                <th className={cn(th, 'hidden md:table-cell')}>Thẻ</th>
                <th className={cn(th, 'hidden text-right xl:table-cell')}>Phí giao</th>
                <th className={th}>Trạng thái</th>
                <th className={cn(th, 'w-12')}>
                  <span className="sr-only">Thao tác</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <SkeletonRows cols={colCount} rows={Math.min(list.size, 8)} />
              ) : items.length === 0 ? (
                <NoRows cols={colCount}>
                  {list.hasFilters ? (
                    <EmptyBlock
                      icon={<Truck className="h-5 w-5" />}
                      title="Không có đơn nào khớp bộ lọc"
                      hint={list.q ? `Không tìm thấy "${list.q}". Thử mã đơn, SĐT hoặc email khác.` : 'Thử chọn trạng thái khác.'}
                      action={
                        <Button type="button" variant="outline" onClick={list.reset}>
                          Xóa bộ lọc
                        </Button>
                      }
                    />
                  ) : (
                    <EmptyBlock
                      icon={<Truck className="h-5 w-5" />}
                      title="Chưa có đơn giao thẻ nào"
                      hint="Khi khách yêu cầu gửi thẻ trúng thưởng về nhà, đơn sẽ hiện ở đây. Bạn cũng có thể tạo đơn thay khách."
                      action={
                        <Button type="button" onClick={() => setFormOpen(true)}>
                          <Plus className="mr-1.5 h-4 w-4" /> Tạo đơn giao
                        </Button>
                      }
                    />
                  )}
                </NoRows>
              ) : (
                items.map((r, idx) => {
                  const meta = DELIVERY_STATUS_META[r.status];
                  return (
                    <tr
                      key={r.id}
                      onClick={() => openView(r.id)}
                      className={cn(
                        'group border-line hover:bg-vca-50/40 cursor-pointer border-t transition dark:border-white/5 dark:hover:bg-white/[0.03]',
                        selected.has(r.id) && 'bg-vca-50/60 dark:bg-white/5',
                      )}
                    >
                      <td className={td} onClick={(e) => e.stopPropagation()}>
                        <SelectBox
                          checked={selected.has(r.id)}
                          onChange={() =>
                            setSelected((prev) => {
                              const n = new Set(prev);
                              if (n.has(r.id)) n.delete(r.id);
                              else n.add(r.id);
                              return n;
                            })
                          }
                          label={`Chọn đơn ${r.requestNo}`}
                        />
                      </td>
                      <td className={cn(td, 'text-[#7a8196] tabular-nums')}>{(list.page - 1) * list.size + idx + 1}</td>
                      <td className={td}>
                        <a
                          href={`?view=${r.id}`}
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            openView(r.id);
                          }}
                          className="text-text-main font-mono text-[12.5px] font-bold hover:underline dark:text-white"
                        >
                          {r.requestNo}
                        </a>
                        <div className="text-[11.5px] text-[#9aa1b3]">{fmtDateTime(r.createdAt)}</div>
                      </td>
                      <td className={td}>
                        <div className="text-text-main font-semibold dark:text-white">{r.userName}</div>
                        <div className="max-w-[200px] truncate text-[11.5px] text-[#7a8196]">{r.userEmail}</div>
                      </td>
                      <td className={cn(td, 'hidden lg:table-cell')}>
                        <div>{r.recipientName}</div>
                        <div className="text-[11.5px] text-[#7a8196]">{r.recipientPhone}</div>
                      </td>
                      <td className={cn(td, 'hidden md:table-cell')}>
                        <div className="flex items-center gap-1">
                          {r.items.slice(0, 3).map((i: any) => (
                            <CardThumb key={i.id} url={i.cardImageUrl} name={i.cardName} className="h-9 w-7" />
                          ))}
                          <span className="ml-1 text-[12px] text-[#7a8196]">{r.items.length} thẻ</span>
                        </div>
                      </td>
                      <td className={cn(td, 'hidden text-right tabular-nums xl:table-cell')}>{formatVnd(r.shippingFee)}</td>
                      <td className={td}>
                        <StatusBadge status={r.status} label={meta?.label} tone={meta?.tone} />
                        {r.trackingCode && <div className="mt-0.5 font-mono text-[11px] text-[#7a8196]">{r.trackingCode}</div>}
                      </td>
                      <td className={cn(td, 'text-right')} onClick={(e) => e.stopPropagation()}>
                        <RowActions
                          label={`Thao tác đơn ${r.requestNo}`}
                          actions={[
                            { label: 'Xem chi tiết', icon: <Eye className="h-4 w-4" />, onSelect: () => openView(r.id) },
                            {
                              label: 'Sửa thông tin',
                              icon: <Pencil className="h-4 w-4" />,
                              onSelect: () => {
                                setEditing(r as unknown as DeliveryDetail);
                                setFormOpen(true);
                              },
                            },
                            ...(r.status !== 'CANCELLED'
                              ? [
                                  {
                                    label: 'Đổi trạng thái',
                                    icon: <RefreshCw className="h-4 w-4" />,
                                    onSelect: () => setStatusFor(r),
                                  },
                                ]
                              : []),
                            r.status === 'CANCELLED'
                              ? {
                                  label: 'Xóa vĩnh viễn',
                                  icon: <Trash2 className="h-4 w-4" />,
                                  destructive: true,
                                  separated: true,
                                  onSelect: () => setDeleteFor(r),
                                }
                              : {
                                  label: 'Hủy đơn',
                                  icon: <XCircle className="h-4 w-4" />,
                                  destructive: true,
                                  separated: true,
                                  onSelect: () => setCancelFor(r),
                                },
                          ]}
                        />
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        <DataPager
          page={list.page}
          pageCount={pageCount}
          pageSize={list.size}
          shown={total}
          onPage={list.setPage}
          onPageSize={list.setSize}
          unit="đơn"
        />
      </section>

      <DeliveryDetailSheet
        open={Boolean(viewId)}
        onOpenChange={(o) => !o && openView(null)}
        detail={detail && detail.id === viewId ? detail : null}
        loading={false}
        onEdit={() => {
          if (detail) {
            setEditing(detail);
            setFormOpen(true);
          }
        }}
        onStatus={() => detail && setStatusFor(detail)}
        onCancel={() => detail && setCancelFor(detail)}
        onDelete={() => detail && setDeleteFor(detail)}
      />

      <DeliveryFormSheet
        open={formOpen}
        onOpenChange={setFormOpen}
        editing={editing && detail && detail.id === editing.id ? detail : editing}
        run={run}
        busy={busy}
        onSaved={(id) => {
          setFormOpen(false);
          if (id && !editing) openView(id);
        }}
      />

      <DeliveryStatusDialog
        open={Boolean(statusFor)}
        onOpenChange={(o) => !o && setStatusFor(null)}
        title={`Đổi trạng thái ${statusFor?.requestNo ?? ''}`}
        description={statusFor ? statusDesc(statusFor) : ''}
        currentStatus={statusFor?.status}
        currentTracking={statusFor?.trackingCode}
        allowCancel
        busy={busy}
        onSubmit={async (v) => {
          if (!statusFor) return;
          const res = await run({ intent: 'status', id: statusFor.id, ...v });
          if (res.ok) {
            toast.success(res.message);
            setStatusFor(null);
          } else {
            toast.error(res.message);
            return res.fieldErrors;
          }
        }}
      />

      <DeliveryStatusDialog
        open={bulkStatusOpen}
        onOpenChange={setBulkStatusOpen}
        title={`Đổi trạng thái ${selected.size} đơn`}
        description="Áp dụng cho tất cả đơn đang chọn trên trang này. Đơn đã hủy sẽ được bỏ qua. Muốn hủy đơn, hãy hủy từng đơn để ghi lý do."
        allowCancel={false}
        busy={busy}
        onSubmit={async (v) => {
          const res = await run({ intent: 'bulkStatus', ids: [...selected], ...v });
          if (res.ok) {
            (res.failed?.length ? toast.warning : toast.success)(res.message);
            setBulkStatusOpen(false);
            setSelected(new Set());
          } else toast.error(res.message);
        }}
      />

      <CancelDeliveryDialog
        target={cancelFor}
        busy={busy}
        onClose={() => setCancelFor(null)}
        onConfirm={async (reason) => {
          if (!cancelFor) return;
          const res = await run({ intent: 'cancel', id: cancelFor.id, reason });
          if (res.ok) {
            toast.success(res.message);
            setCancelFor(null);
          } else toast.error(res.message);
        }}
      />

      <ConfirmDialog
        open={Boolean(deleteFor)}
        onOpenChange={(o) => !o && setDeleteFor(null)}
        title={`Xóa vĩnh viễn đơn ${deleteFor?.requestNo ?? ''}?`}
        description="Đơn này đã hủy: thẻ đã trả về bộ sưu tập và phí đã hoàn cho khách. Xóa sẽ gỡ đơn khỏi danh sách và không khôi phục được. Lịch sử ví của khách vẫn được giữ."
        confirmLabel="Xóa vĩnh viễn"
        loading={busy}
        onConfirm={async () => {
          if (!deleteFor) return;
          const res = await run({ intent: 'delete', id: deleteFor.id });
          if (res.ok) {
            toast.success(res.message);
            if (viewId === deleteFor.id) openView(null);
            setDeleteFor(null);
          } else toast.error(res.message);
        }}
      />
    </div>
  );
}

function CancelDeliveryDialog({
  target,
  busy,
  onClose,
  onConfirm,
}: {
  target: { requestNo: string; shippingFee: number; items: unknown[]; status: string } | null;
  busy: boolean;
  onClose: () => void;
  onConfirm: (reason: string) => Promise<void>;
}) {
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    if (target) {
      setReason('');
      setError('');
    }
  }, [target]);
  return (
    <ConfirmDialog
      open={Boolean(target)}
      onOpenChange={(o) => !o && onClose()}
      title={`Hủy đơn ${target?.requestNo ?? ''}?`}
      description={
        <span className="block space-y-3">
          <span className="block">
            {target?.items.length ?? 0} thẻ sẽ trở lại bộ sưu tập của khách
            {target && target.shippingFee > 0 ? (
              <>
                {' '}
                và <b>{formatVnd(target.shippingFee)}</b> phí giao được hoàn vào ví
              </>
            ) : null}
            . Khách nhận được thông báo kèm lý do.
            {target?.status === 'DELIVERED' && (
              <b className="mt-1 block text-amber-700">Đơn đã giao: chỉ hủy khi hàng bị hoàn về shop.</b>
            )}
          </span>
          <span className="block">
            <label htmlFor="cancel-reason" className="text-text-main mb-1 block text-[13px] font-semibold">
              Lý do hủy <span className="text-red-500">*</span>
            </label>
            <textarea
              id="cancel-reason"
              rows={2}
              value={reason}
              onChange={(e) => {
                setReason(e.target.value);
                setError('');
              }}
              placeholder="VD: Khách đổi ý, gọi điện yêu cầu hủy"
              aria-invalid={!!error}
              className="border-line text-text-main focus:border-vca-500/50 w-full rounded-xl border px-3 py-2 text-[13px] outline-none aria-[invalid=true]:border-red-400"
            />
            {error && <span className="mt-1 block text-[12px] font-medium text-red-500">{error}</span>}
          </span>
        </span>
      }
      confirmLabel="Hủy đơn & hoàn phí"
      cancelLabel="Giữ đơn"
      loading={busy}
      onConfirm={async () => {
        if (reason.trim().length < 3) {
          setError('Nhập lý do hủy (tối thiểu 3 ký tự)');
          return;
        }
        await onConfirm(reason.trim());
      }}
    />
  );
}
