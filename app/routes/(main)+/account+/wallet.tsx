import type { Route } from './+types/wallet';
import type { TopupView } from '~/components/wallet/TopupDialog';
import { useEffect, useState } from 'react';
import { useRevalidator, useSearchParams } from 'react-router';
import { ArrowDownLeft, ArrowUpRight, Plus, QrCode, ReceiptText, Wallet, X } from 'lucide-react';
import { toast } from 'sonner';
import { getDb } from '~/.server/db';
import { requireAuthSession } from '~/.server/guard';
import { getWalletBalance, getWalletConfig, listMyTopups, listMyWalletTransactions } from '~/.server/services/wallet.service';
import { Button } from '~/components/ui/button';
import { ConfirmDialog } from '~/components/ui/confirm-dialog';
import { EmptyBlock, ListPager, ListSearch, TableShell, useListControls } from '~/components/ui/list-controls';
import { StatusBadge } from '~/components/ui/status-badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '~/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '~/components/ui/tabs';
import { TopupDialog } from '~/components/wallet/TopupDialog';
import { apiErrorMessage, http } from '~/lib/http';
import { formatVnd, isTransferContentRequired, TOPUP_STATUS_META, WALLET_TX_TYPE_LABEL } from '~/lib/wallet';

export async function loader({ request, context }: Route.LoaderArgs) {
  const { user, headers } = await requireAuthSession(request, context);
  const db = getDb(context) as any;
  const [balance, config, topups, transactions] = await Promise.all([
    getWalletBalance(db, user.id),
    getWalletConfig(db),
    listMyTopups(db, user.id, { limit: 100 }),
    listMyWalletTransactions(db, user.id, { limit: 100 }),
  ]);
  return Response.json(
    {
      balance,
      minTopup: config.minTopup,
      maxTopup: config.maxTopup,
      requireContent: config.requireContent,
      topups,
      transactions: transactions.items,
    },
    headers ? { headers } : undefined,
  );
}

export const meta: Route.MetaFunction = () => [{ title: 'Ví VCA — VCA TCG' }];

export default function AccountWalletPage({ loaderData }: Route.ComponentProps) {
  const { balance, minTopup, maxTopup, requireContent, topups, transactions } = loaderData as unknown as {
    balance: number;
    minTopup: number;
    maxTopup: number;
    requireContent: boolean;
    topups: any[];
    transactions: any[];
  };
  const revalidator = useRevalidator();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [existing, setExisting] = useState<TopupView | null>(null);
  const [cancelId, setCancelId] = useState<string | null>(null);

  const openNew = () => {
    setExisting(null);
    setDialogOpen(true);
  };

  // Header "Nạp" button lands here with ?nap=1: open the top-up form straight away.
  const [searchParams, setSearchParams] = useSearchParams();
  useEffect(() => {
    if (searchParams.get('nap') !== '1') return;
    openNew();
    setSearchParams(
      (p) => {
        p.delete('nap');
        return p;
      },
      { replace: true, preventScrollReset: true },
    );
  }, [searchParams]); // eslint-disable-line react-hooks/exhaustive-deps

  const openExisting = async (id: string) => {
    try {
      const res = await http.get<TopupView>(`/api/wallet/topups/${id}`);
      setExisting(res.data);
      setDialogOpen(true);
    } catch (err: any) {
      toast.error(apiErrorMessage(err, 'Không tải được lệnh nạp'));
    }
  };

  const handleCancel = async () => {
    if (!cancelId) return;
    try {
      await http.post(`/api/wallet/topups/${cancelId}/cancel`, {});
      toast.success('Đã hủy lệnh nạp');
      setCancelId(null);
      revalidator.revalidate();
    } catch (err: any) {
      toast.error(apiErrorMessage(err, 'Không thể hủy lệnh nạp'));
    }
  };

  const openTopups = topups.filter((t) => t.status === 'PENDING' || t.status === 'AWAITING_VERIFY');
  const txList = useListControls(transactions, (tx) => [
    tx.description,
    WALLET_TX_TYPE_LABEL[tx.type] ?? tx.type,
    tx.amount,
    new Date(tx.createdAt).toLocaleString('vi-VN'),
  ]);
  const topupList = useListControls(topups, (t) => [
    t.transferContent,
    TOPUP_STATUS_META[t.status]?.label,
    t.amount,
    new Date(t.createdAt).toLocaleString('vi-VN'),
  ]);

  return (
    <div className="space-y-6">
      {/* Balance card — VCA pine/gold */}
      <div className="relative overflow-hidden rounded-3xl bg-[radial-gradient(ellipse_at_80%_0%,#285556_0,#173d43_35%,#0d2149_80%)] p-6 text-[#f7f2e6] shadow-lg">
        <div className="pointer-events-none absolute -top-20 -right-12 h-52 w-52 rounded-full border border-[#d1aa5f]/30" />
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-[11px] font-extrabold tracking-[0.2em] text-[#e4c98d] uppercase">
              <Wallet className="h-4 w-4" /> Số dư ví VCA
            </div>
            <div className="mt-2 text-4xl font-bold text-[#f1d99e] tabular-nums">{formatVnd(balance)}</div>
            <p className="mt-2 text-xs text-[#c4d0ca]">Dùng để mở túi mù, thanh toán đơn hàng cửa hàng và phí thẩm định.</p>
          </div>
          <Button
            type="button"
            onClick={openNew}
            className="rounded-xl bg-gradient-to-br from-[#b98f44] to-[#e2c483] font-extrabold text-[#0d2149] hover:brightness-105"
          >
            <Plus className="mr-1.5 h-4 w-4" /> Nạp tiền
          </Button>
        </div>
      </div>

      {openTopups.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-sm font-bold dark:text-white">Lệnh nạp đang chờ</h3>
          {openTopups.map((t) => {
            const meta = TOPUP_STATUS_META[t.status];
            return (
              <div
                key={t.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50/60 p-4 dark:border-amber-500/20 dark:bg-amber-500/5"
              >
                <div>
                  <div className="font-mono text-sm font-black">
                    {isTransferContentRequired(t) ? t.transferContent : <>Mã lệnh {t.code}</>}
                  </div>
                  <div className="text-muted-foreground text-xs">
                    {formatVnd(t.amount)} · {new Date(t.createdAt).toLocaleString('vi-VN')}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <StatusBadge status={t.status} label={meta?.label} tone={meta?.tone} />
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="rounded-xl text-xs"
                    onClick={() => openExisting(t.id)}
                  >
                    <QrCode className="mr-1 h-3.5 w-3.5" /> Xem QR
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="rounded-xl text-xs text-red-600"
                    onClick={() => setCancelId(t.id)}
                  >
                    <X className="mr-1 h-3.5 w-3.5" /> Hủy
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Tabs defaultValue="transactions">
        <TabsList>
          <TabsTrigger value="transactions">Giao dịch ví</TabsTrigger>
          <TabsTrigger value="topups">Lịch sử nạp</TabsTrigger>
        </TabsList>

        <TabsContent value="transactions" className="mt-4 space-y-3">
          {transactions.length === 0 ? (
            <EmptyBlock
              icon={<ReceiptText className="h-5 w-5" />}
              title="Chưa có giao dịch nào"
              hint="Nạp tiền hoặc mở túi mù, mọi biến động số dư sẽ hiện ở đây."
            />
          ) : (
            <>
              <ListSearch value={txList.query} onChange={txList.setQuery} placeholder="Tìm theo mô tả, loại, số tiền" />
              <TableShell>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Thời gian</TableHead>
                      <TableHead>Loại</TableHead>
                      <TableHead>Mô tả</TableHead>
                      <TableHead className="text-right">Số tiền</TableHead>
                      <TableHead className="text-right">Số dư sau</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {txList.pageItems.length === 0 && (
                      <TableRow>
                        <TableCell colSpan={5} className="py-10 text-center text-[13px] text-[#7a8196]">
                          Không có giao dịch khớp &ldquo;{txList.query}&rdquo;
                        </TableCell>
                      </TableRow>
                    )}
                    {txList.pageItems.map((tx) => (
                      <TableRow key={tx.id}>
                        <TableCell className="text-[12.5px] text-[#7a8196] tabular-nums">
                          {new Date(tx.createdAt).toLocaleString('vi-VN')}
                        </TableCell>
                        <TableCell>
                          <span className="text-text-main inline-flex items-center gap-2 text-[13px] font-medium">
                            <span
                              className={`grid h-6 w-6 place-items-center rounded-full ${tx.amount >= 0 ? 'bg-emerald-50 text-emerald-600 dark:bg-emerald-500/10' : 'bg-red-50 text-red-500 dark:bg-red-500/10'}`}
                            >
                              {tx.amount >= 0 ? (
                                <ArrowDownLeft className="h-3.5 w-3.5" />
                              ) : (
                                <ArrowUpRight className="h-3.5 w-3.5" />
                              )}
                            </span>
                            {WALLET_TX_TYPE_LABEL[tx.type] ?? tx.type}
                          </span>
                        </TableCell>
                        <TableCell className="text-[13px] text-[#5f6a80] dark:text-gray-400">
                          <span className="block max-w-[190px] truncate xl:max-w-[230px]" title={tx.description}>
                            {tx.description}
                          </span>
                        </TableCell>
                        <TableCell
                          className={`text-right text-[13.5px] font-semibold tabular-nums ${tx.amount >= 0 ? 'text-emerald-600' : 'text-red-600'}`}
                        >
                          {tx.amount >= 0 ? '+' : '−'}
                          {formatVnd(Math.abs(tx.amount))}
                        </TableCell>
                        <TableCell className="text-right text-[12.5px] text-[#7a8196] tabular-nums">
                          {tx.balanceAfter != null ? formatVnd(tx.balanceAfter) : '—'}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableShell>
              <ListPager
                page={txList.page}
                pageCount={txList.pageCount}
                pageSize={txList.pageSize}
                shown={txList.filtered.length}
                onPage={txList.setPage}
                unit="giao dịch"
              />
            </>
          )}
        </TabsContent>

        <TabsContent value="topups" className="mt-4 space-y-3">
          {topups.length === 0 ? (
            <EmptyBlock
              icon={<QrCode className="h-5 w-5" />}
              title="Bạn chưa tạo lệnh nạp nào"
              hint="Tạo lệnh nạp để nhận mã VietQR và nội dung chuyển khoản riêng."
              action={
                <Button type="button" onClick={openNew} className="rounded-xl">
                  <Plus className="mr-1.5 h-4 w-4" /> Nạp tiền
                </Button>
              }
            />
          ) : (
            <>
              <ListSearch value={topupList.query} onChange={topupList.setQuery} placeholder="Tìm theo nội dung CK, trạng thái" />
              <TableShell>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Thời gian</TableHead>
                      <TableHead>Nội dung CK</TableHead>
                      <TableHead className="text-right">Số tiền</TableHead>
                      <TableHead>Trạng thái</TableHead>
                      <TableHead className="w-[1%]" />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {topupList.pageItems.length === 0 && (
                      <TableRow>
                        <TableCell colSpan={5} className="py-10 text-center text-[13px] text-[#7a8196]">
                          Không có lệnh nạp khớp &ldquo;{topupList.query}&rdquo;
                        </TableCell>
                      </TableRow>
                    )}
                    {topupList.pageItems.map((t) => {
                      const meta = TOPUP_STATUS_META[t.status];
                      const open = t.status === 'PENDING' || t.status === 'AWAITING_VERIFY';
                      return (
                        <TableRow key={t.id}>
                          <TableCell className="text-[12.5px] text-[#7a8196] tabular-nums">
                            {new Date(t.createdAt).toLocaleString('vi-VN')}
                          </TableCell>
                          <TableCell>
                            <span className="text-text-main rounded-md bg-[#f2f4f8] px-2 py-1 font-mono text-[12px] font-semibold dark:bg-white/[0.06]">
                              {t.transferContent}
                            </span>
                          </TableCell>
                          <TableCell className="text-right text-[13.5px] font-semibold tabular-nums">
                            {formatVnd(t.receivedAmount ?? t.amount)}
                          </TableCell>
                          <TableCell>
                            <StatusBadge status={t.status} label={meta?.label} tone={meta?.tone} />
                            {t.rejectReason && <div className="mt-1 text-[11.5px] text-red-600">{t.rejectReason}</div>}
                          </TableCell>
                          <TableCell className="text-right">
                            {open && (
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                className="text-vca-700 dark:text-gold-300 h-8 rounded-lg text-[12.5px]"
                                onClick={() => openExisting(t.id)}
                              >
                                <QrCode className="mr-1 h-3.5 w-3.5" /> Xem QR
                              </Button>
                            )}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </TableShell>
              <ListPager
                page={topupList.page}
                pageCount={topupList.pageCount}
                pageSize={topupList.pageSize}
                shown={topupList.filtered.length}
                onPage={topupList.setPage}
                unit="lệnh nạp"
              />
            </>
          )}
        </TabsContent>
      </Tabs>

      <TopupDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        minTopup={minTopup}
        maxTopup={maxTopup}
        requireContent={requireContent}
        existing={existing}
        onChanged={() => revalidator.revalidate()}
      />

      <ConfirmDialog
        open={Boolean(cancelId)}
        onOpenChange={(v) => !v && setCancelId(null)}
        title="Hủy lệnh nạp?"
        description="Chỉ hủy nếu bạn CHƯA chuyển khoản. Nếu đã chuyển, hãy giữ lệnh để được cộng ví."
        confirmLabel="Hủy lệnh"
        onConfirm={handleCancel}
      />
    </div>
  );
}
