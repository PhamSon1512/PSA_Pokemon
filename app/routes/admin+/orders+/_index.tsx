import type { Route } from './+types/_index';
import type { OrderStatusCode } from '~/lib/order-status';
import { useEffect, useMemo, useRef, useState } from 'react';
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
import { Copy, Download, ExternalLink, Eye, Plus, RefreshCw, ShoppingBag, X, XCircle } from 'lucide-react';
import { toast } from 'sonner';
import { getDb } from '~/.server/db';
import { requireAdminSession } from '~/.server/guard';
import { recordAuditLog } from '~/.server/services/audit-log.service';
import { adminChangeOrderStatus, listAdminOrdersPaged } from '~/.server/services/order.service';
import { BulkBar, DataPager, RequiredMark, RowActions, SelectBox, useDebounced } from '~/components/admin/kit';
import { fmtDateTime, OrderStatusBadge, PaymentStatusBadge, vnd } from '~/components/admin/orders/OrderBadges';
import { OrderDetailSheet } from '~/components/admin/orders/OrderDetailSheet';
import { Button } from '~/components/ui/button';
import { ConfirmDialog } from '~/components/ui/confirm-dialog';
import { ListSearch } from '~/components/ui/list-controls';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '~/components/ui/select';
import { Skeleton } from '~/components/ui/skeleton';
import {
  describeAdminTransition,
  isOrderStatus,
  ORDER_STATUS_META,
  ORDER_STATUSES,
  ordersToCsv,
  PAYMENT_STATUS_META,
  PAYMENT_STATUSES,
} from '~/lib/order-status';
import { cn } from '~/lib/utils';

export async function loader({ request, context }: Route.LoaderArgs) {
  const { headers } = await requireAdminSession(request, context);
  const url = new URL(request.url);
  const filters = {
    q: url.searchParams.get('q') ?? '',
    status: url.searchParams.get('status') ?? '',
    paymentStatus: url.searchParams.get('payment') ?? '',
  };
  const result = await listAdminOrdersPaged(getDb(context), {
    ...filters,
    page: Number(url.searchParams.get('page') ?? 1),
    pageSize: Number(url.searchParams.get('pageSize') ?? 20),
  });
  return data({ ...result, filters }, headers ? { headers } : undefined);
}

type BulkBody = { intent?: string; ids?: string[]; to?: string; note?: string };
export type BulkResult = {
  ok: boolean;
  message: string;
  done?: number;
  skipped?: number;
  failed?: { orderNumber?: string; id: string; reason: string }[];
};

export async function action({ request, context }: Route.ActionArgs) {
  const { user } = await requireAdminSession(request, context);
  let body: BulkBody;
  try {
    body = (await request.json()) as BulkBody;
  } catch {
    return data<BulkResult>({ ok: false, message: 'Dữ liệu gửi lên không hợp lệ' }, { status: 400 });
  }
  if (body.intent !== 'bulkStatus') return data<BulkResult>({ ok: false, message: 'Thao tác không được hỗ trợ' }, { status: 400 });
  const ids = Array.isArray(body.ids) ? [...new Set(body.ids.filter((x) => typeof x === 'string'))].slice(0, 200) : [];
  if (!ids.length) return data<BulkResult>({ ok: false, message: 'Chưa chọn đơn nào' }, { status: 400 });
  if (!isOrderStatus(body.to)) return data<BulkResult>({ ok: false, message: 'Chọn trạng thái mới' }, { status: 400 });
  const to = body.to;

  const db = getDb(context);
  let done = 0;
  let skipped = 0;
  const failed: NonNullable<BulkResult['failed']> = [];
  const changed: string[] = [];
  for (const id of ids) {
    try {
      const r = await adminChangeOrderStatus(db, id, to, user.id, { note: body.note });
      done++;
      changed.push(r.orderNumber);
    } catch (err: any) {
      const msg = String(err?.message ?? '');
      if (msg.startsWith('Đơn đang ở trạng thái')) skipped++;
      else failed.push({ id, reason: Number(err?.statusCode) < 500 ? msg : 'Lỗi hệ thống' });
    }
  }
  if (done) {
    await recordAuditLog(db as any, {
      actorId: user.id,
      actorEmail: user.email,
      action: 'ORDER_STATUS_BULK_CHANGED',
      resource: 'orders',
      summary: `Đổi hàng loạt ${done} đơn sang “${ORDER_STATUS_META[to].label}”`,
      metadata: { to, orders: changed, note: body.note ?? null, failed: failed.length, skipped },
      ip: request.headers.get('cf-connecting-ip'),
    });
  }
  const parts = [`Đã đổi ${done} đơn sang “${ORDER_STATUS_META[to].label}”`];
  if (skipped) parts.push(`${skipped} đơn đã ở trạng thái này`);
  if (failed.length) parts.push(`${failed.length} đơn không đổi được`);
  return data<BulkResult>({ ok: failed.length === 0, message: parts.join(' · '), done, skipped, failed });
}

export const meta: Route.MetaFunction = () => [{ title: 'Quản lý Đơn hàng — VCA TCG Admin' }];

type Row = {
  id: string;
  orderNumber: string;
  customerName: string;
  customerPhone: string | null;
  customerEmail: string | null;
  address: string | null;
  userId: string | null;
  total: number;
  status: string;
  paymentStatus: string;
  paymentMethod: string | null;
  createdAt: string;
  itemCount: number;
};

function downloadCsv(rows: Row[]) {
  const blob = new Blob([ordersToCsv(rows)], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `don-hang-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export default function AdminOrdersPage({ loaderData }: Route.ComponentProps) {
  const { items, total, page, pageSize, pageCount, filters } = loaderData as unknown as {
    items: Row[];
    total: number;
    page: number;
    pageSize: number;
    pageCount: number;
    filters: { q: string; status: string; paymentStatus: string };
  };
  const [searchParams, setSearchParams] = useSearchParams();
  const navigation = useNavigation();
  const navigate = useNavigate();
  const loading = navigation.state === 'loading' && navigation.location?.pathname === '/admin/orders';

  /* ── URL state ── */
  const setParams = (patch: Record<string, string | null>, opts: { resetPage?: boolean; replace?: boolean } = {}) => {
    const next = new URLSearchParams(searchParams);
    for (const [k, v] of Object.entries(patch)) {
      if (!v) next.delete(k);
      else next.set(k, v);
    }
    if (opts.resetPage) next.delete('page');
    setSearchParams(next, { replace: opts.replace, preventScrollReset: true });
  };

  /* ── Debounced search ── */
  const [query, setQuery] = useState(filters.q);
  const debounced = useDebounced(query, 300);
  const firstRun = useRef(true);
  useEffect(() => {
    if (firstRun.current) {
      firstRun.current = false;
      return;
    }
    if (debounced.trim() === (searchParams.get('q') ?? '')) return;
    setParams({ q: debounced.trim() || null }, { resetPage: true, replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debounced]);
  useEffect(() => {
    // Back/forward navigation updates the box.
    if ((searchParams.get('q') ?? '') !== query.trim()) setQuery(searchParams.get('q') ?? '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  /* ── Selection (kept across pages) ── */
  const [selected, setSelected] = useState<Map<string, Row>>(new Map());
  const allOnPage = items.length > 0 && items.every((r) => selected.has(r.id));
  const someOnPage = items.some((r) => selected.has(r.id));
  const toggle = (r: Row) =>
    setSelected((prev) => {
      const next = new Map(prev);
      if (next.has(r.id)) next.delete(r.id);
      else next.set(r.id, r);
      return next;
    });
  const toggleAllOnPage = () =>
    setSelected((prev) => {
      const next = new Map(prev);
      if (allOnPage) items.forEach((r) => next.delete(r.id));
      else items.forEach((r) => next.set(r.id, r));
      return next;
    });
  // Keep stored rows fresh after status changes.
  useEffect(() => {
    setSelected((prev) => {
      if (!prev.size) return prev;
      const next = new Map(prev);
      items.forEach((r) => next.has(r.id) && next.set(r.id, r));
      return next;
    });
  }, [items]);

  /* ── Quick view sheet ── */
  const [openId, setOpenId] = useState<string | null>(null);
  const openRow = items.find((r) => r.id === openId);

  /* ── Bulk status ── */
  const bulk = useFetcher<BulkResult>();
  const [bulkTo, setBulkTo] = useState<OrderStatusCode | null>(null);
  const [bulkIds, setBulkIds] = useState<string[]>([]);
  const [bulkNote, setBulkNote] = useState('');
  const [bulkError, setBulkError] = useState('');
  const bulkRows = bulkIds.map((id) => selected.get(id) ?? items.find((r) => r.id === id)).filter(Boolean) as Row[];
  const bulkPlan = useMemo(() => {
    if (!bulkTo) return { change: 0, same: 0, needsReason: false, restores: 0 };
    let change = 0;
    let same = 0;
    let needsReason = false;
    let restores = 0;
    for (const r of bulkRows) {
      if (!isOrderStatus(r.status)) continue;
      const t = describeAdminTransition(r.status, bulkTo);
      if (!t.allowed) same++;
      else {
        change++;
        if (t.needsReason) needsReason = true;
        if (t.stock === 'restore') restores++;
      }
    }
    return { change, same, needsReason, restores };
  }, [bulkTo, bulkRows]);

  const startBulk = (to: OrderStatusCode, ids: string[]) => {
    setBulkIds(ids);
    setBulkTo(to);
    setBulkNote('');
    setBulkError('');
  };
  const submitBulk = () => {
    if (!bulkTo) return;
    if (bulkPlan.needsReason && !bulkNote.trim()) {
      setBulkError('Nhập lý do để lưu vào lịch sử từng đơn');
      return;
    }
    bulk.submit(
      { intent: 'bulkStatus', ids: bulkIds, to: bulkTo, note: bulkNote.trim() },
      { method: 'post', encType: 'application/json' },
    );
  };
  useEffect(() => {
    if (bulk.state !== 'idle' || !bulk.data) return;
    if (bulk.data.ok) toast.success(bulk.data.message);
    else toast.error(bulk.data.message);
    if ((bulk.data.done ?? 0) > 0 || bulk.data.ok) {
      setBulkTo(null);
      if (bulkIds.length > 1) setSelected(new Map());
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bulk.state, bulk.data]);

  const hasFilters = !!(filters.q || filters.status || filters.paymentStatus);
  const offset = (page - 1) * pageSize;

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(`Đã sao chép ${text}`);
    } catch {
      toast.error('Không sao chép được');
    }
  };

  return (
    <div className="space-y-4 pb-10">
      {/* Toolbar */}
      <div className="border-line flex flex-wrap items-center gap-2.5 rounded-2xl border bg-white p-3 shadow-xs dark:border-white/10 dark:bg-[#171c22]">
        <ListSearch value={query} onChange={setQuery} placeholder="Tìm mã đơn, tên, SĐT, email…" className="sm:w-[300px]" />
        <Select
          value={filters.status || 'all'}
          onValueChange={(v) => setParams({ status: v === 'all' ? null : v }, { resetPage: true })}
        >
          <SelectTrigger className="h-10 w-[170px] rounded-xl" aria-label="Lọc theo trạng thái đơn">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Mọi trạng thái đơn</SelectItem>
            {ORDER_STATUSES.map((s) => (
              <SelectItem key={s} value={s}>
                {ORDER_STATUS_META[s].label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select
          value={filters.paymentStatus || 'all'}
          onValueChange={(v) => setParams({ payment: v === 'all' ? null : v }, { resetPage: true })}
        >
          <SelectTrigger className="h-10 w-[175px] rounded-xl" aria-label="Lọc theo thanh toán">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Mọi thanh toán</SelectItem>
            {PAYMENT_STATUSES.map((s) => (
              <SelectItem key={s} value={s}>
                {PAYMENT_STATUS_META[s].label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <div className="ml-auto flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="icon"
            aria-label="Tải lại danh sách"
            className="h-10 w-10 cursor-pointer rounded-xl"
            onClick={() => setSearchParams(new URLSearchParams(searchParams), { replace: true, preventScrollReset: true })}
          >
            <RefreshCw className={cn('h-4 w-4', loading && 'animate-spin')} />
          </Button>
          <Button
            asChild
            className="bg-vca-700 hover:bg-vca-800 h-10 cursor-pointer gap-1.5 rounded-xl px-4 font-semibold text-white"
          >
            <Link to="/admin/orders/new">
              <Plus className="h-4 w-4" /> Tạo đơn
            </Link>
          </Button>
        </div>
      </div>

      {/* Active filters */}
      {hasFilters && (
        <div className="flex flex-wrap items-center gap-2 text-[12.5px]">
          <span className="text-[#7a8196]">Đang lọc:</span>
          {filters.q && (
            <FilterChip
              label={`Từ khoá “${filters.q}”`}
              onRemove={() => {
                setQuery('');
                setParams({ q: null }, { resetPage: true });
              }}
            />
          )}
          {filters.status && isOrderStatus(filters.status) && (
            <FilterChip
              label={`Trạng thái: ${ORDER_STATUS_META[filters.status].label}`}
              onRemove={() => setParams({ status: null }, { resetPage: true })}
            />
          )}
          {filters.paymentStatus && (
            <FilterChip
              label={`Thanh toán: ${PAYMENT_STATUS_META[filters.paymentStatus as keyof typeof PAYMENT_STATUS_META]?.label ?? filters.paymentStatus}`}
              onRemove={() => setParams({ payment: null }, { resetPage: true })}
            />
          )}
          <button
            type="button"
            className="text-vca-700 dark:text-gold-300 cursor-pointer font-semibold hover:underline"
            onClick={() => {
              setQuery('');
              setSearchParams(new URLSearchParams(pageSize !== 20 ? { pageSize: String(pageSize) } : {}));
            }}
          >
            Xoá bộ lọc
          </button>
        </div>
      )}

      <p className="sr-only" aria-live="polite">
        {total} đơn hàng
      </p>

      <BulkBar count={selected.size} onClear={() => setSelected(new Map())}>
        <Select value="" onValueChange={(v) => startBulk(v as OrderStatusCode, [...selected.keys()])}>
          <SelectTrigger
            className="h-8 w-[190px] rounded-lg bg-white text-[13px] dark:bg-white/5"
            aria-label="Đổi trạng thái các đơn đã chọn"
          >
            <SelectValue placeholder="Đổi trạng thái hàng loạt" />
          </SelectTrigger>
          <SelectContent>
            {ORDER_STATUSES.map((s) => (
              <SelectItem key={s} value={s}>
                {ORDER_STATUS_META[s].label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-8 cursor-pointer gap-1.5 rounded-lg bg-white dark:bg-white/5"
          onClick={() => downloadCsv([...selected.values()])}
        >
          <Download className="h-3.5 w-3.5" /> Xuất CSV ({selected.size})
        </Button>
      </BulkBar>

      {/* Table */}
      <div className="border-line overflow-hidden rounded-2xl border bg-white shadow-xs dark:border-white/10 dark:bg-[#171c22]">
        {items.length === 0 && !loading ? (
          <div className="px-6 py-16 text-center">
            <ShoppingBag className="mx-auto mb-3 h-10 w-10 text-[#b5bac8]" />
            {hasFilters ? (
              <>
                <p className="text-text-main text-[14px] font-semibold">Không có đơn nào khớp bộ lọc</p>
                <p className="mt-1 text-[13px] text-[#7a8196]">
                  {filters.q ? `Không tìm thấy “${filters.q}”. ` : ''}Thử bỏ bớt điều kiện lọc.
                </p>
                <Button
                  type="button"
                  variant="outline"
                  className="mt-4 cursor-pointer rounded-xl"
                  onClick={() => {
                    setQuery('');
                    setSearchParams(new URLSearchParams());
                  }}
                >
                  Xoá bộ lọc
                </Button>
              </>
            ) : (
              <>
                <p className="text-text-main text-[14px] font-semibold">Chưa có đơn hàng nào</p>
                <p className="mt-1 text-[13px] text-[#7a8196]">Đơn khách đặt trên web và đơn bạn tạo tay sẽ hiện ở đây.</p>
                <Button asChild className="mt-4 rounded-xl">
                  <Link to="/admin/orders/new">
                    <Plus className="mr-1.5 h-4 w-4" /> Tạo đơn
                  </Link>
                </Button>
              </>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[13px]">
              <thead className="border-line border-b bg-[#f8f9fb] text-[11.5px] font-semibold tracking-wide text-[#6b7287] uppercase dark:border-white/10 dark:bg-white/5">
                <tr>
                  <th className="w-10 px-3 py-3">
                    <SelectBox
                      checked={allOnPage}
                      indeterminate={someOnPage}
                      onChange={toggleAllOnPage}
                      label="Chọn tất cả đơn trên trang này"
                    />
                  </th>
                  <th className="w-12 px-2 py-3 text-center">STT</th>
                  <th className="px-3 py-3">Mã đơn</th>
                  <th className="px-3 py-3">Khách hàng</th>
                  <th className="hidden px-3 py-3 lg:table-cell">Ngày đặt</th>
                  <th className="hidden px-3 py-3 text-center md:table-cell">SL</th>
                  <th className="px-3 py-3 text-right">Tổng tiền</th>
                  <th className="hidden px-3 py-3 md:table-cell">Thanh toán</th>
                  <th className="px-3 py-3">Trạng thái</th>
                  <th className="w-12 px-2 py-3">
                    <span className="sr-only">Thao tác</span>
                  </th>
                </tr>
              </thead>
              <tbody className={cn('divide-line divide-y dark:divide-white/10', loading && 'opacity-60')}>
                {loading && items.length === 0
                  ? Array.from({ length: Math.min(pageSize, 8) }, (_, i) => (
                      <tr key={i}>
                        {Array.from({ length: 10 }, (__, j) => (
                          <td key={j} className="px-3 py-3.5">
                            <Skeleton className="h-4 w-full" />
                          </td>
                        ))}
                      </tr>
                    ))
                  : items.map((o, i) => {
                      const isSel = selected.has(o.id);
                      return (
                        <tr
                          key={o.id}
                          onClick={() => setOpenId(o.id)}
                          className={cn(
                            'group cursor-pointer transition-colors hover:bg-[#f8f9fb] dark:hover:bg-white/5',
                            isSel && 'bg-vca-50/60 dark:bg-vca-500/10',
                            openId === o.id && 'bg-vca-50 dark:bg-vca-500/10',
                          )}
                        >
                          <td className="px-3 py-3" onClick={(e) => e.stopPropagation()}>
                            <SelectBox checked={isSel} onChange={() => toggle(o)} label={`Chọn đơn ${o.orderNumber}`} />
                          </td>
                          <td className="px-2 py-3 text-center text-[#7a8196] tabular-nums">{offset + i + 1}</td>
                          <td className="px-3 py-3">
                            <Link
                              to={`/admin/orders/${o.id}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
                                e.preventDefault();
                                setOpenId(o.id);
                              }}
                              className="text-text-main hover:text-vca-700 dark:hover:text-gold-300 font-bold whitespace-nowrap hover:underline"
                            >
                              #{o.orderNumber}
                            </Link>
                          </td>
                          <td className="px-3 py-3">
                            <div className="text-text-main font-semibold">{o.customerName}</div>
                            <div className="text-[12px] text-[#7a8196]">
                              {o.customerPhone || o.customerEmail || '—'}
                              {!o.userId && (
                                <span className="ml-1.5 rounded bg-[#f1f2f5] px-1.5 py-px text-[10.5px] dark:bg-white/10">
                                  Khách lẻ
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="hidden px-3 py-3 text-[12.5px] whitespace-nowrap text-[#7a8196] lg:table-cell">
                            {fmtDateTime(o.createdAt)}
                          </td>
                          <td className="hidden px-3 py-3 text-center tabular-nums md:table-cell">{o.itemCount}</td>
                          <td className="text-text-main px-3 py-3 text-right font-bold whitespace-nowrap tabular-nums">
                            {vnd(o.total)}
                          </td>
                          <td className="hidden px-3 py-3 md:table-cell">
                            <PaymentStatusBadge status={o.paymentStatus} />
                          </td>
                          <td className="px-3 py-3">
                            <OrderStatusBadge status={o.status} />
                          </td>
                          <td className="px-2 py-3 text-right" onClick={(e) => e.stopPropagation()}>
                            <RowActions
                              label={`Thao tác cho đơn ${o.orderNumber}`}
                              actions={[
                                { label: 'Xem nhanh', icon: <Eye className="h-4 w-4" />, onSelect: () => setOpenId(o.id) },
                                {
                                  label: 'Mở trang chi tiết',
                                  icon: <ExternalLink className="h-4 w-4" />,
                                  onSelect: () => navigate(`/admin/orders/${o.id}`),
                                },
                                {
                                  label: 'Sao chép mã đơn',
                                  icon: <Copy className="h-4 w-4" />,
                                  onSelect: () => copy(o.orderNumber),
                                },
                                {
                                  label: 'Xuất CSV đơn này',
                                  icon: <Download className="h-4 w-4" />,
                                  onSelect: () => downloadCsv([o]),
                                },
                                ...(o.status !== 'CANCELLED'
                                  ? [
                                      {
                                        label: 'Hủy đơn',
                                        icon: <XCircle className="h-4 w-4" />,
                                        destructive: true,
                                        separated: true,
                                        onSelect: () => startBulk('CANCELLED', [o.id]),
                                      },
                                    ]
                                  : []),
                              ]}
                            />
                          </td>
                        </tr>
                      );
                    })}
              </tbody>
            </table>
          </div>
        )}
        <DataPager
          page={page}
          pageCount={pageCount}
          pageSize={pageSize}
          shown={total}
          unit="đơn"
          onPage={(p) => setParams({ page: p > 1 ? String(p) : null })}
          onPageSize={(n) => setParams({ pageSize: n === 20 ? null : String(n) }, { resetPage: true })}
        />
      </div>

      <OrderDetailSheet orderId={openId} orderNumber={openRow?.orderNumber} onOpenChange={(o) => !o && setOpenId(null)} />

      <ConfirmDialog
        open={!!bulkTo}
        onOpenChange={(o) => !o && bulk.state === 'idle' && setBulkTo(null)}
        variant={bulkTo === 'CANCELLED' ? 'destructive' : 'default'}
        loading={bulk.state !== 'idle'}
        title={
          bulkTo === 'CANCELLED'
            ? bulkIds.length === 1
              ? `Hủy đơn #${bulkRows[0]?.orderNumber ?? ''}?`
              : `Hủy ${bulkPlan.change} đơn hàng?`
            : `Chuyển ${bulkPlan.change} đơn sang “${bulkTo ? ORDER_STATUS_META[bulkTo].label : ''}”?`
        }
        confirmLabel={bulkTo === 'CANCELLED' ? 'Hủy đơn' : 'Đổi trạng thái'}
        cancelLabel="Quay lại"
        onConfirm={submitBulk}
        description={
          <>
            <span className="block">
              {bulkPlan.change > 0
                ? `${bulkPlan.change} đơn sẽ được đổi trạng thái.`
                : 'Các đơn đã chọn đều đang ở trạng thái này.'}
              {bulkPlan.same > 0 && ` ${bulkPlan.same} đơn đã ở trạng thái này sẽ được bỏ qua.`}
              {bulkPlan.restores > 0 && ` Hàng của ${bulkPlan.restores} đơn bị hủy sẽ được trả lại kho.`}
            </span>
            <label className="text-text-main mt-3 block text-[13px] font-semibold">
              {bulkPlan.needsReason ? 'Lý do' : 'Ghi chú'}
              {bulkPlan.needsReason ? <RequiredMark /> : <span className="font-normal text-[#7a8196]"> (không bắt buộc)</span>}
              <textarea
                rows={3}
                maxLength={500}
                value={bulkNote}
                aria-invalid={!!bulkError || undefined}
                onChange={(e) => {
                  setBulkNote(e.target.value);
                  if (bulkError && e.target.value.trim()) setBulkError('');
                }}
                placeholder="Ghi vào lịch sử từng đơn"
                className={cn(
                  'border-line text-text-main focus:border-vca-500/50 focus:ring-vca-500/10 mt-1.5 block w-full resize-y rounded-xl border bg-white px-3 py-2 text-[13.5px] outline-none focus:ring-4 dark:bg-white/[0.03]',
                  bulkError && 'border-red-400',
                )}
              />
            </label>
            {bulkError && (
              <span role="alert" className="mt-1 block text-[12px] font-medium text-red-500">
                {bulkError}
              </span>
            )}
            {bulk.data && !bulk.data.ok && bulk.data.failed?.length ? (
              <span className="mt-2 block text-[12px] text-red-600">
                {bulk.data.failed
                  .slice(0, 3)
                  .map((f) => f.reason)
                  .join(' · ')}
              </span>
            ) : null}
          </>
        }
      />
    </div>
  );
}

function FilterChip({ label, onRemove }: { label: string; onRemove: () => void }) {
  return (
    <span className="border-line text-text-main inline-flex items-center gap-1 rounded-full border bg-white py-0.5 pr-1 pl-2.5 font-medium dark:border-white/10 dark:bg-white/5">
      {label}
      <button
        type="button"
        onClick={onRemove}
        aria-label={`Bỏ lọc ${label}`}
        className="grid h-5 w-5 cursor-pointer place-items-center rounded-full hover:bg-black/5 dark:hover:bg-white/10"
      >
        <X className="h-3 w-3" />
      </button>
    </span>
  );
}

export function ErrorBoundary() {
  const error = useRouteError();
  return (
    <div className="rounded-2xl border border-red-200 bg-red-50 p-8 text-center text-[13px] text-red-700 dark:border-red-500/20 dark:bg-red-500/10 dark:text-red-300">
      <p className="text-[14px] font-semibold">Không tải được danh sách đơn hàng.</p>
      <p className="mt-1 opacity-80">{isRouteErrorResponse(error) ? error.statusText : 'Vui lòng thử lại sau ít phút.'}</p>
      <Button type="button" variant="outline" className="mt-4 cursor-pointer rounded-xl" onClick={() => window.location.reload()}>
        <RefreshCw className="mr-1.5 h-4 w-4" /> Tải lại
      </Button>
    </div>
  );
}
