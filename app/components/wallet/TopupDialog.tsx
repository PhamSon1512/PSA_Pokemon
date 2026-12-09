import type { PaymentAccountLike } from '~/lib/wallet';
import { useEffect, useState } from 'react';
import { useForm } from '@mantine/form';
import { Check, CheckCircle2, Copy, Loader2, QrCode, ShieldCheck, Wallet } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '~/components/ui/button';
import { CurrencyInput } from '~/components/ui/currency-input';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '~/components/ui/dialog';
import { Input } from '~/components/ui/input';
import { Label } from '~/components/ui/label';
import { apiErrorMessage, http } from '~/lib/http';
import { cn } from '~/lib/utils';
import { buildTransferQr, formatVnd, isTransferContentRequired } from '~/lib/wallet';

export interface TopupView {
  id: string;
  code: string;
  transferContent: string;
  amount: number;
  status: string;
  paymentAccount: (PaymentAccountLike & { note?: string | null }) | null;
}

interface TopupDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  minTopup: number;
  maxTopup: number;
  /**
   * Current "Nội dung chuyển khoản theo cú pháp" setting (step 1 copy). Step 2 follows the top-up itself,
   * so a top-up created before the admin switched the setting keeps its own rule.
   */
  requireContent?: boolean;
  /** Re-open an existing PENDING top-up straight at the QR step. */
  existing?: TopupView | null;
  onChanged?: () => void;
}

const PRESETS = [50_000, 100_000, 200_000, 500_000, 1_000_000, 2_000_000];

const errMsg = (err: unknown, fallback: string) => apiErrorMessage(err, fallback);

export function TopupDialog({
  open,
  onOpenChange,
  minTopup,
  maxTopup,
  requireContent = true,
  existing,
  onChanged,
}: TopupDialogProps) {
  const [topup, setTopup] = useState<TopupView | null>(existing ?? null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) setTopup(existing ?? null);
  }, [open, existing]);

  const form = useForm<{ amount: number | undefined; customerNote: string }>({
    initialValues: { amount: 100_000, customerNote: '' },
    validate: {
      amount: (v) => (!v || v < minTopup || v > maxTopup ? `Số tiền từ ${formatVnd(minTopup)} đến ${formatVnd(maxTopup)}` : null),
    },
  });

  const handleCreate = form.onSubmit(async (values) => {
    setBusy(true);
    try {
      const res = await http.post<TopupView>('/api/wallet/topups', {
        amount: values.amount,
        customerNote: values.customerNote.trim() || null,
      });
      setTopup(res.data);
      onChanged?.();
    } catch (err) {
      toast.error(errMsg(err, 'Không thể tạo lệnh nạp'));
    } finally {
      setBusy(false);
    }
  });

  const handleConfirm = async () => {
    if (!topup) return;
    setBusy(true);
    try {
      await http.post(`/api/wallet/topups/${topup.id}/confirm`, {});
      toast.success('Đã gửi yêu cầu xác nhận. Ví sẽ được cộng ngay khi hệ thống nhận được tiền.');
      onChanged?.();
      onOpenChange(false);
      form.reset();
    } catch (err) {
      toast.error(errMsg(err, 'Không thể xác nhận'));
    } finally {
      setBusy(false);
    }
  };

  const copy = (text: string, label: string) => {
    navigator.clipboard?.writeText(text);
    toast.success(`Đã sao chép ${label}`);
  };

  const account = topup?.paymentAccount;
  const contentRequired = topup ? isTransferContentRequired(topup) : requireContent;
  const qr = topup && account ? buildTransferQr(account, topup.amount, contentRequired ? topup.transferContent : '') : null;
  const presets = PRESETS.filter((p) => p >= minTopup && p <= maxTopup);
  const step = topup ? 2 : 1;

  return (
    <Dialog open={open} onOpenChange={(o) => (busy ? undefined : onOpenChange(o))}>
      <DialogContent className="max-h-[92vh] gap-0 overflow-y-auto p-0 sm:max-w-[520px]">
        {/* Header: title + 2-step progress */}
        <div className="border-line bg-background sticky top-0 z-10 border-b px-6 pt-6 pb-5 dark:bg-[#111a2d]">
          <DialogHeader className="text-left">
            <div className="flex items-center gap-3">
              <span className="text-vca-950 grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-[#e2c483] to-[#b98f44] shadow-[inset_0_1px_0_rgba(255,255,255,0.5)]">
                <Wallet className="h-[18px] w-[18px]" strokeWidth={2} />
              </span>
              <div className="min-w-0">
                <DialogTitle className="text-[17px] font-semibold">
                  {topup ? 'Chuyển khoản để nạp ví' : 'Nạp tiền vào ví VCA'}
                </DialogTitle>
                <DialogDescription className="mt-0.5 text-[12.5px]">
                  {topup ? 'Quét mã VietQR hoặc chuyển khoản thủ công' : 'Thanh toán qua VietQR, cộng ví khi tiền về'}
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>
          <ol className="mt-5 grid grid-cols-2 gap-2 text-[12px] font-medium" aria-label="Các bước nạp tiền">
            {['Chọn số tiền', 'Chuyển khoản'].map((label, i) => {
              const n = i + 1;
              const done = step > n;
              const active = step === n;
              return (
                <li key={label} className="flex flex-col gap-1.5" aria-current={active ? 'step' : undefined}>
                  <span
                    className={cn(
                      'h-1 rounded-full',
                      done || active ? 'bg-vca-700 dark:bg-gold-400' : 'bg-[#e8ebf1] dark:bg-white/10',
                    )}
                  />
                  <span className={cn(active ? 'text-text-main' : 'text-[#9aa1b3]')}>
                    {n}. {label}
                  </span>
                </li>
              );
            })}
          </ol>
        </div>

        {!topup ? (
          <form onSubmit={handleCreate} className="space-y-5 px-6 py-5">
            <div>
              <Label htmlFor="topupAmount" className="text-[13px]">
                Số tiền nạp <span className="text-red-500">*</span>
              </Label>
              <div
                className={cn(
                  'focus-within:border-vca-500/50 focus-within:ring-vca-500/10 mt-2 rounded-2xl border bg-[#f7f8fb] px-4 py-3 transition focus-within:bg-white focus-within:ring-4 dark:bg-white/[0.03]',
                  form.errors.amount ? 'border-red-300' : 'border-transparent',
                )}
              >
                <CurrencyInput
                  id="topupAmount"
                  value={form.values.amount}
                  onChange={(v) => form.setFieldValue('amount', v)}
                  className="h-10 border-0 bg-transparent p-0 pr-12 text-left text-[26px] font-semibold tracking-tight tabular-nums shadow-none hover:bg-transparent focus-visible:ring-0 md:text-[26px] dark:bg-transparent dark:hover:bg-transparent"
                />
              </div>
              {form.errors.amount ? (
                <p className="mt-1.5 text-[12px] text-red-600" role="alert">
                  {form.errors.amount}
                </p>
              ) : (
                <p className="mt-1.5 text-[12px] text-[#7a8196]">
                  Từ {formatVnd(minTopup)} đến {formatVnd(maxTopup)} mỗi lệnh
                </p>
              )}
            </div>

            <div className="grid grid-cols-3 gap-2" role="group" aria-label="Chọn nhanh số tiền">
              {presets.map((p) => {
                const on = form.values.amount === p;
                return (
                  <button
                    key={p}
                    type="button"
                    aria-pressed={on}
                    onClick={() => form.setFieldValue('amount', p)}
                    className={cn(
                      'relative h-11 cursor-pointer rounded-xl text-[13px] font-semibold tabular-nums transition',
                      on
                        ? 'bg-vca-50 text-vca-800 ring-vca-600 dark:bg-gold-400/10 dark:text-gold-200 dark:ring-gold-400 ring-[1.5px]'
                        : 'bg-[#f3f5f9] text-[#3d4660] hover:bg-[#eaedf3] dark:bg-white/[0.04] dark:text-gray-300 dark:hover:bg-white/[0.08]',
                    )}
                  >
                    {formatVnd(p)}
                    {on && <Check className="absolute top-1.5 right-1.5 h-3 w-3" strokeWidth={3} />}
                  </button>
                );
              })}
            </div>

            <div>
              <Label htmlFor="topupNote" className="text-[13px]">
                Ghi chú <span className="font-normal text-[#9aa1b3]">(không bắt buộc)</span>
              </Label>
              <Input
                id="topupNote"
                maxLength={120}
                className="focus-visible:border-vca-500/50 mt-2 h-11 rounded-xl border-transparent bg-[#f7f8fb] focus-visible:bg-white dark:bg-white/[0.03]"
                placeholder="VD: chuyển từ tài khoản Vietcombank"
                {...form.getInputProps('customerNote')}
              />
            </div>

            <div className="flex items-start gap-2.5 rounded-xl bg-[#f7f8fb] p-3 text-[12px] leading-relaxed text-[#5f6a80] dark:bg-white/[0.03] dark:text-gray-400">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
              {requireContent
                ? 'Mỗi lệnh có nội dung chuyển khoản riêng. Ví được cộng sau khi VCA đối soát giao dịch.'
                : 'Bạn chuyển khoản với nội dung bất kỳ. Ví được cộng sau khi VCA đối soát số tiền và thời gian chuyển.'}
            </div>

            <Button type="submit" disabled={busy} className="h-12 w-full rounded-xl text-[14px] font-semibold">
              {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <QrCode className="mr-2 h-4 w-4" />}
              {busy ? 'Đang tạo mã…' : `Tạo mã VietQR · ${formatVnd(form.values.amount ?? 0)}`}
            </Button>
          </form>
        ) : !account ? (
          <p className="px-6 py-5 text-sm text-red-600">Tài khoản nhận tiền không còn khả dụng. Vui lòng huỷ lệnh và tạo lại.</p>
        ) : (
          <div className="space-y-4 px-6 py-5">
            {qr && (
              <div className="flex flex-col items-center rounded-2xl bg-[#f7f8fb] p-3 sm:p-4 dark:bg-white/[0.03]">
                <div className="w-full max-w-[340px] rounded-2xl bg-white p-2.5 shadow-[0_10px_30px_-12px_rgba(13,33,73,0.4)]">
                  <img src={qr.src} alt="Mã VietQR chuyển khoản" className="aspect-square w-full object-contain" />
                </div>
                <p className="mt-3 text-[12.5px] text-[#7a8196]">
                  Mở app ngân hàng → Quét mã QR
                  {qr.prefilled && ' · số tiền và nội dung tự điền sẵn'}
                </p>
                {!qr.prefilled && contentRequired && (
                  <p className="mt-2 text-center text-[12px] font-semibold text-amber-700">
                    Mã này không điền sẵn nội dung, hãy nhập đúng nội dung chuyển khoản bên dưới.
                  </p>
                )}
              </div>
            )}

            <dl className="overflow-hidden rounded-2xl bg-[#f7f8fb] text-[13px] dark:bg-white/[0.03]">
              {[
                ['Ngân hàng', `${account.bankName} (${account.bankCode})`, null],
                ['Số tài khoản', account.accountNo, 'số tài khoản'],
                ['Chủ tài khoản', account.accountName, null],
                ['Số tiền', formatVnd(topup.amount), null],
              ].map(([k, v, copyLabel]) => (
                <div
                  key={k}
                  className="flex items-center justify-between gap-3 border-b border-white px-4 py-2.5 dark:border-white/5"
                >
                  <dt className="text-[#7a8196]">{k}</dt>
                  <dd className="text-text-main flex items-center gap-1 text-right font-semibold">
                    {v}
                    {copyLabel && (
                      <button
                        type="button"
                        aria-label={`Sao chép ${copyLabel}`}
                        className="hover:text-vca-700 grid h-7 w-7 cursor-pointer place-items-center rounded-lg text-[#7a8196] hover:bg-white dark:hover:bg-white/10"
                        onClick={() => copy(String(v), String(copyLabel))}
                      >
                        <Copy className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </dd>
                </div>
              ))}
              {contentRequired ? (
                <div className="flex items-center justify-between gap-3 bg-amber-50 px-4 py-3 dark:bg-amber-500/10">
                  <dt className="font-semibold text-amber-800 dark:text-amber-300">
                    Nội dung CK <span className="font-normal">(bắt buộc)</span>
                  </dt>
                  <dd className="flex items-center gap-1 font-mono text-[15px] font-bold text-amber-900 dark:text-amber-200">
                    {topup.transferContent}
                    <button
                      type="button"
                      aria-label="Sao chép nội dung chuyển khoản"
                      className="grid h-7 w-7 cursor-pointer place-items-center rounded-lg hover:bg-amber-100 dark:hover:bg-white/10"
                      onClick={() => copy(topup.transferContent, 'nội dung chuyển khoản')}
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </button>
                  </dd>
                </div>
              ) : (
                <div className="flex items-center justify-between gap-3 px-4 py-2.5">
                  <dt className="text-[#7a8196]">Nội dung CK</dt>
                  <dd className="text-text-main text-right font-semibold">Ghi tùy ý</dd>
                </div>
              )}
            </dl>
            <p className="text-[12px] text-[#7a8196]">
              {contentRequired
                ? 'Giữ nguyên nội dung chuyển khoản để hệ thống nhận ra lệnh của bạn.'
                : `Bạn có thể ghi nội dung bất kỳ (ví dụ tên hoặc số điện thoại). VCA đối chiếu theo số tiền và thời gian; khi cần hỗ trợ, hãy báo mã lệnh ${topup.code}.`}
              {account.note ? ` ${account.note}` : ''}
            </p>

            {topup.status === 'PENDING' ? (
              <Button
                type="button"
                disabled={busy}
                onClick={handleConfirm}
                className="h-12 w-full rounded-xl text-[14px] font-semibold"
              >
                {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <CheckCircle2 className="mr-2 h-4 w-4" />}
                Tôi đã chuyển khoản
              </Button>
            ) : (
              <p className="rounded-xl bg-sky-50 p-3 text-center text-[13px] text-sky-800 dark:bg-sky-500/10 dark:text-sky-300">
                Đã ghi nhận bạn báo chuyển khoản. Ví sẽ được cộng ngay khi tiền về.
              </p>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
