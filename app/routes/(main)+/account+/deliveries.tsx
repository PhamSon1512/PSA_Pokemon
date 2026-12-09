import type { Route } from './+types/deliveries';
import { useMemo, useState } from 'react';
import { Link, useRevalidator } from 'react-router';
import { Check, ChevronRight, Copy, Truck } from 'lucide-react';
import { toast } from 'sonner';
import { getDb } from '~/.server/db';
import { requireAuthSession } from '~/.server/guard';
import { listMyDeliveries } from '~/.server/services/mystery.service';
import { Button } from '~/components/ui/button';
import { ConfirmDialog } from '~/components/ui/confirm-dialog';
import { EmptyBlock, ListPager, ListSearch, TableShell, useListControls } from '~/components/ui/list-controls';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '~/components/ui/sheet';
import { StatusBadge } from '~/components/ui/status-badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '~/components/ui/table';
import { apiErrorMessage, http } from '~/lib/http';
import { DELIVERY_STATUS_META, RARITY_META } from '~/lib/mystery';
import { cn } from '~/lib/utils';
import { formatVnd } from '~/lib/wallet';

export async function loader({ request, context }: Route.LoaderArgs) {
  const { user, headers } = await requireAuthSession(request, context);
  const deliveries = await listMyDeliveries(getDb(context) as any, user.id);
  return Response.json({ deliveries }, headers ? { headers } : undefined);
}

export const meta: Route.MetaFunction = () => [{ title: 'Đơn giao thẻ — VCA TCG' }];

const STEPS = ['PENDING', 'CONFIRMED', 'PACKING', 'SHIPPED', 'DELIVERED'] as const;
const fmt = (v: unknown) => (v ? new Date(v as string).toLocaleString('vi-VN') : null);
const thumb = (u?: string | null) => (u ? u.replace(/_hires\.png$/, '.png') : null);

export default function AccountDeliveriesPage({ loaderData }: Route.ComponentProps) {
  const { deliveries } = loaderData as unknown as { deliveries: any[] };
  const revalidator = useRevalidator();
  const [cancelId, setCancelId] = useState<string | null>(null);
  const [status, setStatus] = useState('all');
  const [openId, setOpenId] = useState<string | null>(null);

  const byStatus = useMemo(
    () => (status === 'all' ? deliveries : deliveries.filter((d) => d.status === status)),
    [deliveries, status],
  );
  const list = useListControls(byStatus, (d) => [
    d.requestNo,
    d.recipientName,
    d.recipientPhone,
    d.trackingCode,
    d.carrier,
    ...d.items.map((i: any) => i.cardName),
  ]);
  const current = deliveries.find((d) => d.id === openId) ?? null;
  const counts = useMemo(() => {
    const m: Record<string, number> = {};
    deliveries.forEach((d) => (m[d.status] = (m[d.status] ?? 0) + 1));
    return m;
  }, [deliveries]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="text-[10px] font-extrabold tracking-[0.2em] text-[#a17b3b] uppercase">Giao thẻ thật</div>
          <h2 className="font-serif text-2xl dark:text-white">Đơn giao thẻ</h2>
          <p className="text-muted-foreground text-sm">Theo dõi từng đơn từ lúc VCA đóng gói đến khi thẻ tới tay bạn.</p>
        </div>
        <Button asChild className="rounded-xl">
          <Link to="/account/collection">Chọn thẻ để giao</Link>
        </Button>
      </div>

      {deliveries.length === 0 ? (
        <EmptyBlock
          icon={<Truck className="h-5 w-5" />}
          title="Chưa có đơn giao thẻ"
          hint="Vào bộ sưu tập, chọn những lá muốn cầm trên tay rồi tạo đơn giao."
          action={
            <Button asChild className="rounded-xl">
              <Link to="/account/collection">Mở bộ sưu tập</Link>
            </Button>
          }
        />
      ) : (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <ListSearch value={list.query} onChange={list.setQuery} placeholder="Mã đơn, người nhận, mã vận đơn, tên thẻ" />
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Lọc theo trạng thái">
              {['all', ...Object.keys(DELIVERY_STATUS_META).filter((s) => counts[s])].map((s) => (
                <button
                  key={s}
                  type="button"
                  aria-pressed={status === s}
                  onClick={() => setStatus(s)}
                  className={cn(
                    'h-8 cursor-pointer rounded-full px-3 text-[12px] font-medium transition',
                    status === s
                      ? 'bg-vca-900 dark:bg-gold-400 dark:text-vca-950 text-white'
                      : 'bg-[#f2f4f8] text-[#4d5872] hover:bg-[#e8ebf1] dark:bg-white/5 dark:text-gray-300',
                  )}
                >
                  {s === 'all' ? 'Tất cả' : DELIVERY_STATUS_META[s].label}
                  <span className="ml-1.5 opacity-60">{s === 'all' ? deliveries.length : counts[s]}</span>
                </button>
              ))}
            </div>
          </div>

          <TableShell>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Mã đơn</TableHead>
                  <TableHead>Thẻ</TableHead>
                  <TableHead>Người nhận</TableHead>
                  <TableHead>Trạng thái</TableHead>
                  <TableHead className="text-right">Phí giao</TableHead>
                  <TableHead className="w-[1%]" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {list.pageItems.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={6} className="py-10 text-center text-[13px] text-[#7a8196]">
                      Không có đơn giao khớp bộ lọc
                    </TableCell>
                  </TableRow>
                )}
                {list.pageItems.map((d) => {
                  const meta = DELIVERY_STATUS_META[d.status];
                  return (
                    <TableRow key={d.id} className="cursor-pointer" onClick={() => setOpenId(d.id)}>
                      <TableCell>
                        <div className="text-text-main font-mono text-[13px] font-semibold">{d.requestNo}</div>
                        <div className="text-[11.5px] text-[#7a8196] tabular-nums">{fmt(d.createdAt)}</div>
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center">
                          {d.items.slice(0, 4).map((i: any, k: number) => (
                            <span
                              key={i.id}
                              className="bg-vca-900 -ml-2 h-[42px] w-[30px] overflow-hidden rounded-[4px] ring-2 ring-white first:ml-0 dark:ring-[#111a2d]"
                              style={{ zIndex: 10 - k }}
                            >
                              {thumb(i.cardImageUrl) && (
                                <img src={thumb(i.cardImageUrl)!} alt="" loading="lazy" className="h-full w-full object-cover" />
                              )}
                            </span>
                          ))}
                          <span className="ml-2.5 text-[12.5px] text-[#5f6a80]">{d.items.length} thẻ</span>
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="text-text-main text-[13px]">{d.recipientName}</div>
                        <div className="text-[11.5px] text-[#7a8196]">{d.recipientPhone}</div>
                      </TableCell>
                      <TableCell>
                        <StatusBadge status={d.status} label={meta?.label} tone={meta?.tone} />
                      </TableCell>
                      <TableCell className="text-right text-[13px] font-semibold tabular-nums">
                        {formatVnd(d.shippingFee)}
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="text-vca-700 dark:text-gold-300 h-8 rounded-lg text-[12.5px]"
                          onClick={(e) => (e.stopPropagation(), setOpenId(d.id))}
                        >
                          Chi tiết <ChevronRight className="ml-0.5 h-3.5 w-3.5" />
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </TableShell>
          <ListPager
            page={list.page}
            pageCount={list.pageCount}
            pageSize={list.pageSize}
            shown={list.filtered.length}
            onPage={list.setPage}
            unit="đơn"
          />
        </div>
      )}

      <Sheet open={Boolean(current)} onOpenChange={(v) => !v && setOpenId(null)}>
        <SheetContent side="right" className="w-full gap-0 overflow-y-auto p-0 sm:max-w-[460px] dark:bg-[#0f1729]">
          {current && (
            <>
              <SheetHeader className="border-line border-b px-6 py-5">
                <SheetTitle className="font-mono text-[18px]">{current.requestNo}</SheetTitle>
                <SheetDescription>
                  Tạo lúc {fmt(current.createdAt)} · {current.items.length} thẻ
                </SheetDescription>
                <div className="pt-1">
                  <StatusBadge
                    status={current.status}
                    label={DELIVERY_STATUS_META[current.status]?.label}
                    tone={DELIVERY_STATUS_META[current.status]?.tone}
                  />
                </div>
              </SheetHeader>

              <div className="space-y-6 px-6 py-5">
                {current.status === 'CANCELLED' ? (
                  <div className="rounded-xl bg-red-50 p-3 text-[13px] text-red-700 dark:bg-red-500/10 dark:text-red-300">
                    Đơn đã huỷ{current.cancelledAt ? ` lúc ${fmt(current.cancelledAt)}` : ''}.{' '}
                    {current.cancelledReason && `Lý do: ${current.cancelledReason}`}
                  </div>
                ) : (
                  <ol className="space-y-0" aria-label="Tiến trình đơn">
                    {STEPS.map((s, i) => {
                      const reached = STEPS.indexOf(current.status) >= i;
                      const at =
                        s === 'PENDING'
                          ? current.createdAt
                          : s === 'SHIPPED'
                            ? current.shippedAt
                            : s === 'DELIVERED'
                              ? current.deliveredAt
                              : null;
                      return (
                        <li key={s} className="relative flex gap-3 pb-4 last:pb-0">
                          {i < STEPS.length - 1 && (
                            <span
                              className={cn(
                                'absolute top-5 left-[9px] h-full w-[2px]',
                                reached && STEPS.indexOf(current.status) > i ? 'bg-emerald-500' : 'bg-[#e8ebf1] dark:bg-white/10',
                              )}
                            />
                          )}
                          <span
                            className={cn(
                              'relative z-10 grid h-5 w-5 shrink-0 place-items-center rounded-full',
                              reached
                                ? 'bg-emerald-500 text-white'
                                : 'border-2 border-[#d9dde6] bg-white dark:border-white/15 dark:bg-transparent',
                            )}
                          >
                            {reached && <Check className="h-3 w-3" strokeWidth={3} />}
                          </span>
                          <div className="-mt-0.5">
                            <div className={cn('text-[13.5px]', reached ? 'text-text-main font-semibold' : 'text-[#9aa1b3]')}>
                              {DELIVERY_STATUS_META[s].label}
                            </div>
                            {reached && fmt(at) && <div className="text-[11.5px] text-[#7a8196]">{fmt(at)}</div>}
                          </div>
                        </li>
                      );
                    })}
                  </ol>
                )}

                {current.trackingCode && (
                  <div className="flex items-center justify-between gap-3 rounded-xl bg-sky-50 px-4 py-3 text-[13px] text-sky-900 dark:bg-sky-500/10 dark:text-sky-200">
                    <span>
                      Mã vận đơn {current.carrier && <span className="text-sky-700/80">({current.carrier})</span>}
                      <b className="ml-1 font-mono">{current.trackingCode}</b>
                    </span>
                    <button
                      type="button"
                      aria-label="Sao chép mã vận đơn"
                      className="grid h-7 w-7 cursor-pointer place-items-center rounded-lg hover:bg-sky-100 dark:hover:bg-white/10"
                      onClick={() => {
                        navigator.clipboard?.writeText(current.trackingCode);
                        toast.success('Đã sao chép mã vận đơn');
                      }}
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}

                <section>
                  <h3 className="mb-2 text-[11px] font-semibold tracking-[0.16em] text-[#8b8f9c] uppercase">Giao tới</h3>
                  <div className="rounded-xl bg-[#f7f8fb] p-4 text-[13px] leading-relaxed dark:bg-white/[0.03]">
                    <div className="text-text-main font-semibold">
                      {current.recipientName} · {current.recipientPhone}
                    </div>
                    <div className="text-[#5f6a80] dark:text-gray-400">
                      {[current.address, current.ward, current.district, current.province].filter(Boolean).join(', ')}
                    </div>
                    {current.customerNote && (
                      <div className="mt-2 text-[12.5px] text-[#7a8196]">Ghi chú: {current.customerNote}</div>
                    )}
                  </div>
                </section>

                <section>
                  <h3 className="mb-2 text-[11px] font-semibold tracking-[0.16em] text-[#8b8f9c] uppercase">
                    Thẻ trong đơn ({current.items.length})
                  </h3>
                  <div className="grid grid-cols-3 gap-2.5">
                    {current.items.map((i: any) => (
                      <figure key={i.id}>
                        <div
                          className="bg-vca-900 aspect-[5/7] overflow-hidden rounded-lg"
                          style={{ boxShadow: `0 0 0 1.5px ${RARITY_META[i.cardRarity]?.color ?? 'transparent'}` }}
                        >
                          {thumb(i.cardImageUrl) && (
                            <img
                              src={thumb(i.cardImageUrl)!}
                              alt={i.cardName}
                              loading="lazy"
                              className="h-full w-full object-cover"
                            />
                          )}
                        </div>
                        <figcaption className="mt-1 truncate text-[11.5px] font-medium">{i.cardName}</figcaption>
                      </figure>
                    ))}
                  </div>
                </section>

                <div className="flex items-center justify-between rounded-xl bg-[#f7f8fb] px-4 py-3 text-[13px] dark:bg-white/[0.03]">
                  <span className="text-[#7a8196]">Phí giao đã trả từ ví</span>
                  <b className="tabular-nums">{formatVnd(current.shippingFee)}</b>
                </div>

                {current.status === 'PENDING' && (
                  <Button
                    type="button"
                    variant="outline"
                    className="w-full rounded-xl border-red-200 text-red-600 hover:bg-red-50 dark:border-red-500/30 dark:hover:bg-red-500/10"
                    onClick={() => setCancelId(current.id)}
                  >
                    Huỷ đơn giao
                  </Button>
                )}
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>

      <ConfirmDialog
        open={Boolean(cancelId)}
        onOpenChange={(v) => !v && setCancelId(null)}
        title="Huỷ đơn giao thẻ?"
        description="Thẻ sẽ trở lại bộ sưu tập và phí giao được hoàn vào ví."
        confirmLabel="Huỷ đơn"
        onConfirm={async () => {
          if (!cancelId) return;
          try {
            await http.post(`/api/mystery/deliveries/${cancelId}/cancel`, {});
            toast.success('Đã huỷ đơn, phí đã hoàn vào ví');
            setCancelId(null);
            setOpenId(null);
            revalidator.revalidate();
          } catch (err: any) {
            toast.error(apiErrorMessage(err, 'Không thể huỷ đơn'));
          }
        }}
      />
    </div>
  );
}
