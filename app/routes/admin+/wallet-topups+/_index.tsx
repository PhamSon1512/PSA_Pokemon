import type { Route } from './+types/_index';
import type { OpsActionResult } from '~/components/admin/ops/action-result';
import type { TopupDetail } from '~/components/admin/ops/topup-ui';
import { useEffect, useState } from 'react';
import { data, useSearchParams } from 'react-router';
import { Ban, CheckCircle2, Eye, PlusCircle, Wallet, XCircle } from 'lucide-react';
import { toast } from 'sonner';
import { getDb } from '~/.server/db';
import { requireAdminSession } from '~/.server/guard';
import { cancelTopupsAdmin, createManualCredit, getTopupAdmin, topupKpis } from '~/.server/services/wallet-admin.service';
import { adminListTopups, approveTopup, rejectTopup } from '~/.server/services/wallet.service';
import { BulkBar, DataPager, RowActions, SelectBox } from '~/components/admin/kit';
import { errorMessage, opsFail, opsOk } from '~/components/admin/ops/action-result';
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
import {
  ApproveTopupDialog,
  CopyChip,
  isOpenTopup,
  ManualCreditSheet,
  ReasonDialog,
  TopupDetailSheet,
} from '~/components/admin/ops/topup-ui';
import { Button } from '~/components/ui/button';
import { ConfirmDialog } from '~/components/ui/confirm-dialog';
import { EmptyBlock } from '~/components/ui/list-controls';
import { StatusBadge } from '~/components/ui/status-badge';
import { cn } from '~/lib/utils';
import { formatVnd, MANUAL_CREDIT_PREFIX, TOPUP_STATUS_META } from '~/lib/wallet';

const STATUS_FILTERS: { value: string; label: string }[] = [
  { value: 'open', label: 'Cần xử lý' },
  { value: 'AWAITING_VERIFY', label: 'Khách báo đã chuyển khoản' },
  { value: 'PENDING', label: 'Chờ khách chuyển khoản' },
  { value: 'APPROVED', label: 'Đã cộng ví' },
  { value: 'REJECTED', label: 'Bị từ chối' },
  { value: 'CANCELLED', label: 'Đã hủy' },
  { value: 'all', label: 'Tất cả' },
];

export async function loader({ request, context }: Route.LoaderArgs) {
  const { user, headers } = await requireAdminSession(request, context);
  const url = new URL(request.url);
  const db = getDb(context) as any;
  const size = [10, 20, 50, 100].includes(Number(url.searchParams.get('size'))) ? Number(url.searchParams.get('size')) : 20;
  const page = Math.max(1, Number(url.searchParams.get('page')) || 1);
  const viewId = url.searchParams.get('view');
  const [list, kpis, detail] = await Promise.all([
    adminListTopups(db, {
      status: url.searchParams.get('status') || 'open',
      search: (url.searchParams.get('q') ?? '').slice(0, 80),
      limit: size,
      offset: (page - 1) * size,
    }),
    topupKpis(db),
    viewId ? getTopupAdmin(db, viewId).catch(() => null) : Promise.resolve(null),
  ]);
  return data(
    { items: list.items, total: Number(list.total), kpis, detail, canManualCredit: user.role === 'superadmin' },
    headers ? { headers } : undefined,
  );
}

export async function action({ request, context }: Route.ActionArgs): Promise<OpsActionResult> {
  const { user } = await requireAdminSession(request, context);
  const db = getDb(context) as any;
  const ip = request.headers.get('cf-connecting-ip');
  const actor = { id: user.id, email: user.email, ip };
  let body: any;
  try {
    body = await request.json();
  } catch {
    return opsFail('Dữ liệu gửi lên không hợp lệ');
  }
  try {
    switch (body.intent) {
      case 'approve': {
        const amount = Math.floor(Number(body.receivedAmount));
        const r = await approveTopup(db, String(body.id), {
          actorId: user.id,
          actorEmail: user.email,
          receivedAmount: amount,
          note: body.note || null,
          ip,
        });
        if (r.idempotent) return opsOk('Lệnh này đã được duyệt trước đó, không cộng thêm');
        return opsOk(`Đã cộng ${formatVnd(r.topup?.receivedAmount ?? amount)} vào ví khách (${r.topup?.code})`);
      }
      case 'reject': {
        await rejectTopup(db, String(body.id), { actorId: user.id, reason: String(body.reason ?? ''), ip });
        return opsOk('Đã từ chối lệnh nạp, khách đã được thông báo kèm lý do');
      }
      case 'bulkApprove': {
        const ids: string[] = Array.isArray(body.ids) ? body.ids.slice(0, 100) : [];
        if (!ids.length) return opsFail('Chưa chọn lệnh nào');
        const failed: { id: string; reason: string }[] = [];
        let done = 0;
        let sum = 0;
        for (const id of ids) {
          try {
            const r = await approveTopup(db, id, { actorId: user.id, actorEmail: user.email, ip, note: 'Duyệt hàng loạt' });
            if (!r.idempotent) {
              done++;
              sum += r.topup?.receivedAmount ?? 0;
            }
          } catch (err) {
            failed.push({ id, reason: errorMessage(err) });
          }
        }
        if (done === 0)
          return {
            ok: false,
            message: failed.length ? `Không duyệt được lệnh nào: ${failed[0].reason}` : 'Các lệnh đã chọn đều đã được xử lý',
            failed,
          };
        return opsOk(
          `Đã duyệt ${done} lệnh, cộng tổng ${formatVnd(sum)}${failed.length ? `. ${failed.length} lệnh bị bỏ qua (${failed[0].reason})` : ''}`,
          { done, failed },
        );
      }
      case 'cancel': {
        const ids: string[] = Array.isArray(body.ids) ? body.ids.slice(0, 100) : [String(body.id)];
        const r = await cancelTopupsAdmin(db, actor, ids, body.reason);
        return opsOk(`Đã hủy ${r.done} lệnh nạp${r.skipped ? ` (${r.skipped} lệnh đã xử lý trước đó được giữ nguyên)` : ''}`, {
          done: r.done,
        });
      }
      case 'manualCredit': {
        const r: any = await createManualCredit(db, actor, {
          userId: String(body.userId ?? ''),
          amount: Math.floor(Number(body.amount)),
          reason: String(body.reason ?? ''),
        });
        if (r.errors) return opsFail('Vui lòng sửa các ô báo lỗi', r.errors);
        return opsOk(`Đã cộng ${formatVnd(Math.floor(Number(body.amount)))} vào ví khách (mã ${r.code})`, { id: r.id });
      }
      default:
        return opsFail('Thao tác không được hỗ trợ');
    }
  } catch (err) {
    return opsFail(errorMessage(err));
  }
}

export const meta: Route.MetaFunction = () => [{ title: 'Duyệt nạp ví — VCA TCG Admin' }];

export function ErrorBoundary() {
  return <OpsRouteError title="Duyệt nạp ví" />;
}

type Row = Route.ComponentProps['loaderData']['items'][number];

export default function AdminWalletTopupsPage({ loaderData }: Route.ComponentProps) {
  const { items, total, kpis, detail, canManualCredit } = loaderData as typeof loaderData & { detail: TopupDetail | null };
  const list = useUrlList({ status: 'open' });
  const loading = useListLoading();
  const { run, busy } = useOpsAction();
  const [params, setParams] = useSearchParams();
  const viewId = params.get('view');

  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [approveFor, setApproveFor] = useState<Row | TopupDetail | null>(null);
  const [rejectFor, setRejectFor] = useState<Row | TopupDetail | null>(null);
  const [cancelIds, setCancelIds] = useState<string[] | null>(null);
  const [bulkApproveOpen, setBulkApproveOpen] = useState(false);
  const [creditOpen, setCreditOpen] = useState(false);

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

  const by = kpis.byStatus;
  const n = (s: string) => by[s]?.n ?? 0;
  const amt = (s: string) => by[s]?.amount ?? 0;
  const pageCount = Math.max(1, Math.ceil(total / list.size));
  const allOnPage = items.length > 0 && items.every((i) => selected.has(i.id));
  const someOnPage = items.some((i) => selected.has(i.id));
  const selectedOpen = items.filter((i) => selected.has(i.id) && isOpenTopup(i.status));
  const selectedOpenSum = selectedOpen.reduce((a, b) => a + b.amount, 0);
  const colCount = 8;
  const statusLabel = STATUS_FILTERS.find((f) => f.value === list.status)?.label ?? list.status;

  const kpi = (key: string, label: string, count: number, money: number, tone: any) => ({
    key,
    label,
    value: count.toLocaleString('vi-VN'),
    sub: formatVnd(money),
    tone,
    active: list.status === key,
    onClick: () => list.setStatus(key),
  });

  return (
    <div className="space-y-5">
      <OpsHeader
        icon={<Wallet className="h-5 w-5" />}
        title="Duyệt nạp ví"
        description={
          <>
            Đối chiếu <b>nội dung chuyển khoản</b> và số tiền trong sao kê ngân hàng, rồi bấm "Đã nhận tiền" để cộng ví khách.
          </>
        }
        actions={
          canManualCredit ? (
            <Button type="button" onClick={() => setCreditOpen(true)}>
              <PlusCircle className="mr-1.5 h-4 w-4" /> Cộng tiền thủ công
            </Button>
          ) : undefined
        }
      />

      <KpiStrip
        items={[
          { ...kpi('open', 'Cần xử lý', n('PENDING') + n('AWAITING_VERIFY'), amt('PENDING') + amt('AWAITING_VERIFY'), 'warning') },
          kpi('AWAITING_VERIFY', 'Khách báo đã CK', n('AWAITING_VERIFY'), amt('AWAITING_VERIFY'), 'info'),
          kpi('APPROVED', 'Đã cộng ví', n('APPROVED'), amt('APPROVED'), 'success'),
          {
            key: 'today',
            label: 'Cộng ví hôm nay',
            value: kpis.today.n.toLocaleString('vi-VN'),
            sub: formatVnd(kpis.today.amount),
            tone: 'brand',
          },
          kpi('REJECTED', 'Bị từ chối', n('REJECTED'), amt('REJECTED'), 'danger'),
          kpi('CANCELLED', 'Đã hủy', n('CANCELLED'), amt('CANCELLED'), 'neutral'),
        ]}
      />

      <section className="border-line overflow-hidden rounded-2xl border bg-white dark:border-white/10 dark:bg-[#171c22]">
        <OpsToolbar
          search={list.search}
          onSearch={list.setSearch}
          placeholder="Mã nạp, nội dung CK, tên, email, SĐT…"
          filters={
            <select
              aria-label="Lọc theo trạng thái"
              value={list.status}
              onChange={(e) => list.setStatus(e.target.value)}
              className="border-line h-10 cursor-pointer rounded-xl border bg-white px-3 text-[13px] dark:bg-white/[0.03]"
            >
              {STATUS_FILTERS.map((f) => (
                <option key={f.value} value={f.value}>
                  {f.label}
                </option>
              ))}
            </select>
          }
          resultText={`${total.toLocaleString('vi-VN')} lệnh`}
        />
        <FilterChips
          chips={[
            ...(list.q ? [{ label: `Từ khóa: "${list.q}"`, onRemove: () => list.setSearch('') }] : []),
            ...(list.status !== 'open' ? [{ label: `Trạng thái: ${statusLabel}`, onRemove: () => list.setStatus('open') }] : []),
          ]}
          onReset={list.reset}
        />
        {selected.size > 0 && (
          <div className="px-4 pt-3">
            <BulkBar count={selected.size} onClear={() => setSelected(new Set())}>
              <span className="text-[12px] text-[#6b7287]">{selectedOpen.length} lệnh đang chờ xử lý</span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={selectedOpen.length === 0}
                onClick={() => setCancelIds(selectedOpen.map((t) => t.id))}
              >
                <Ban className="mr-1.5 h-3.5 w-3.5" /> Hủy lệnh
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={selectedOpen.length === 0}
                onClick={() => setBulkApproveOpen(true)}
                className="bg-emerald-600 text-white hover:bg-emerald-700"
              >
                <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" /> Duyệt {selectedOpen.length} lệnh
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
                    label="Chọn tất cả lệnh trên trang này"
                  />
                </th>
                <th className={cn(th, 'w-12')}>STT</th>
                <th className={th}>Khách hàng</th>
                <th className={th}>Nội dung chuyển khoản</th>
                <th className={cn(th, 'text-right')}>Số tiền</th>
                <th className={th}>Trạng thái</th>
                <th className={cn(th, 'hidden lg:table-cell')}>Thời gian</th>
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
                  {list.q || list.status !== 'open' ? (
                    <EmptyBlock
                      icon={<Wallet className="h-5 w-5" />}
                      title="Không có lệnh nạp nào khớp bộ lọc"
                      hint={
                        list.q
                          ? `Không tìm thấy "${list.q}". Thử mã nạp, nội dung CK hoặc SĐT khác.`
                          : `Chưa có lệnh nào ở trạng thái "${statusLabel}".`
                      }
                      action={
                        <Button type="button" variant="outline" onClick={list.reset}>
                          Xóa bộ lọc
                        </Button>
                      }
                    />
                  ) : (
                    <EmptyBlock
                      icon={<CheckCircle2 className="h-5 w-5" />}
                      title="Không còn lệnh nạp nào cần xử lý"
                      hint="Khi khách tạo lệnh nạp ví hoặc báo đã chuyển khoản, lệnh sẽ hiện ở đây."
                      action={
                        <Button type="button" variant="outline" onClick={() => list.setStatus('all')}>
                          Xem tất cả lệnh nạp
                        </Button>
                      }
                    />
                  )}
                </NoRows>
              ) : (
                items.map((t, idx) => {
                  const meta = TOPUP_STATUS_META[t.status] ?? { label: t.status, tone: 'neutral' as const };
                  const open = isOpenTopup(t.status);
                  const manual = t.transferContent.startsWith(`${MANUAL_CREDIT_PREFIX} `);
                  return (
                    <tr
                      key={t.id}
                      onClick={() => openView(t.id)}
                      className={cn(
                        'group border-line hover:bg-vca-50/40 cursor-pointer border-t transition dark:border-white/5 dark:hover:bg-white/[0.03]',
                        selected.has(t.id) && 'bg-vca-50/60 dark:bg-white/5',
                      )}
                    >
                      <td className={td} onClick={(e) => e.stopPropagation()}>
                        <SelectBox
                          checked={selected.has(t.id)}
                          onChange={() =>
                            setSelected((prev) => {
                              const s = new Set(prev);
                              if (s.has(t.id)) s.delete(t.id);
                              else s.add(t.id);
                              return s;
                            })
                          }
                          label={`Chọn lệnh ${t.code}`}
                        />
                      </td>
                      <td className={cn(td, 'text-[#7a8196] tabular-nums')}>{(list.page - 1) * list.size + idx + 1}</td>
                      <td className={td}>
                        <a
                          href={`?view=${t.id}`}
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            openView(t.id);
                          }}
                          className="text-text-main font-semibold hover:underline dark:text-white"
                        >
                          {t.userName}
                        </a>
                        <div className="max-w-[200px] truncate text-[11.5px] text-[#7a8196]">{t.userEmail}</div>
                        <div className="text-[11.5px] text-[#7a8196]">{t.userPhone}</div>
                      </td>
                      <td className={td}>
                        <CopyChip text={t.transferContent} label="nội dung CK" />
                        <div className="mt-1 flex flex-wrap gap-x-2 text-[11px] text-[#7a8196]">
                          {manual ? (
                            <span className="text-vca-700 dark:text-gold-300 font-semibold">Admin cộng tay</span>
                          ) : (
                            t.bankName && (
                              <span>
                                → {t.bankName} · {t.accountNo}
                              </span>
                            )
                          )}
                          {t.proofUrl && <span className="text-sky-600">Có ảnh chứng từ</span>}
                        </div>
                      </td>
                      <td className={cn(td, 'text-right whitespace-nowrap')}>
                        <div className="text-text-main font-bold tabular-nums dark:text-white">{formatVnd(t.amount)}</div>
                        {t.receivedAmount != null && t.receivedAmount !== t.amount && (
                          <div className="text-[11px] text-emerald-600">Thực nhận {formatVnd(t.receivedAmount)}</div>
                        )}
                      </td>
                      <td className={td}>
                        <StatusBadge status={t.status} label={meta.label} tone={meta.tone} />
                        {t.rejectReason && (
                          <div className="mt-0.5 max-w-[180px] truncate text-[11px] text-red-600">{t.rejectReason}</div>
                        )}
                      </td>
                      <td className={cn(td, 'hidden text-[12px] whitespace-nowrap text-[#7a8196] lg:table-cell')}>
                        <div>Tạo: {fmtDateTime(t.createdAt)}</div>
                        {t.customerConfirmedAt && <div className="text-sky-600">Báo CK: {fmtDateTime(t.customerConfirmedAt)}</div>}
                        {t.reviewedAt && <div>Xử lý: {fmtDateTime(t.reviewedAt)}</div>}
                      </td>
                      <td className={cn(td, 'text-right')} onClick={(e) => e.stopPropagation()}>
                        <RowActions
                          label={`Thao tác lệnh ${t.code}`}
                          actions={[
                            { label: 'Xem chi tiết', icon: <Eye className="h-4 w-4" />, onSelect: () => openView(t.id) },
                            ...(open
                              ? [
                                  {
                                    label: 'Đã nhận tiền — cộng ví',
                                    icon: <CheckCircle2 className="h-4 w-4 text-emerald-600" />,
                                    onSelect: () => setApproveFor(t),
                                  },
                                  {
                                    label: 'Từ chối',
                                    icon: <XCircle className="h-4 w-4" />,
                                    destructive: true,
                                    separated: true,
                                    onSelect: () => setRejectFor(t),
                                  },
                                  {
                                    label: 'Hủy lệnh',
                                    icon: <Ban className="h-4 w-4" />,
                                    destructive: true,
                                    onSelect: () => setCancelIds([t.id]),
                                  },
                                ]
                              : []),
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
          unit="lệnh"
        />
      </section>

      <TopupDetailSheet
        open={Boolean(viewId)}
        onOpenChange={(o) => !o && openView(null)}
        detail={detail && detail.id === viewId ? detail : null}
        onApprove={() => detail && setApproveFor(detail)}
        onReject={() => detail && setRejectFor(detail)}
        onCancel={() => detail && setCancelIds([detail.id])}
      />

      <ApproveTopupDialog target={approveFor} busy={busy} run={run} onClose={() => setApproveFor(null)} />

      <ReasonDialog
        open={Boolean(rejectFor)}
        title={`Từ chối lệnh nạp ${rejectFor?.code ?? ''}`}
        description={`Ví khách không được cộng tiền. Khách nhận thông báo kèm lý do. Số tiền yêu cầu: ${formatVnd(rejectFor?.amount ?? 0)}.`}
        label="Lý do từ chối"
        required
        placeholder="VD: Không tìm thấy giao dịch trong sao kê"
        confirmLabel="Từ chối lệnh nạp"
        busy={busy}
        onClose={() => setRejectFor(null)}
        onSubmit={async (reason) => {
          const res = await run({ intent: 'reject', id: rejectFor!.id, reason });
          if (!res.ok) return res.message;
          toast.success(res.message);
          setRejectFor(null);
        }}
      />

      <ReasonDialog
        open={Boolean(cancelIds)}
        title={cancelIds && cancelIds.length > 1 ? `Hủy ${cancelIds.length} lệnh nạp?` : 'Hủy lệnh nạp?'}
        description="Dùng khi khách tạo nhầm hoặc không chuyển khoản. Ví không thay đổi; khách nhận thông báo lệnh đã hủy và có thể tạo lệnh mới."
        label="Lý do hủy"
        required={false}
        confirmLabel={cancelIds && cancelIds.length > 1 ? `Hủy ${cancelIds.length} lệnh` : 'Hủy lệnh'}
        busy={busy}
        onClose={() => setCancelIds(null)}
        onSubmit={async (reason) => {
          const res = await run({ intent: 'cancel', ids: cancelIds, reason });
          if (!res.ok) return res.message;
          toast.success(res.message);
          setCancelIds(null);
          setSelected(new Set());
        }}
      />

      <ConfirmDialog
        open={bulkApproveOpen}
        onOpenChange={setBulkApproveOpen}
        title={`Duyệt ${selectedOpen.length} lệnh nạp?`}
        description={
          <>
            Cộng tổng <b>{formatVnd(selectedOpenSum)}</b> vào ví {new Set(selectedOpen.map((t) => t.userId)).size} khách, mỗi lệnh
            cộng đúng số tiền khách yêu cầu. Chỉ duyệt khi đã thấy đủ các giao dịch trong sao kê. Không hoàn tác được.
            {selected.size > selectedOpen.length && (
              <span className="mt-2 block">{selected.size - selectedOpen.length} lệnh đã xử lý trong lựa chọn sẽ được bỏ qua.</span>
            )}
          </>
        }
        confirmLabel={`Duyệt & cộng ${formatVnd(selectedOpenSum)}`}
        variant="default"
        loading={busy}
        onConfirm={async () => {
          const res = await run({ intent: 'bulkApprove', ids: selectedOpen.map((t) => t.id) });
          if (res.ok) {
            (res.failed?.length ? toast.warning : toast.success)(res.message);
            setSelected(new Set());
            setBulkApproveOpen(false);
          } else toast.error(res.message);
        }}
      />

      <ManualCreditSheet
        open={creditOpen}
        onOpenChange={setCreditOpen}
        busy={busy}
        run={run}
        onDone={(id) => {
          setCreditOpen(false);
          if (id) openView(id);
        }}
      />
    </div>
  );
}
