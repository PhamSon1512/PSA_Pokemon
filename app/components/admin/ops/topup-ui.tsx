/** Duyệt nạp ví — detail sheet, approve / reject dialogs, manual credit sheet. */
import type { OpsActionResult } from './action-result';
import type { CustomerOption } from './ops-ui';
import type { getTopupAdmin } from '~/.server/services/wallet-admin.service';
import { useEffect, useState } from 'react';
import { CheckCircle2, Copy, ExternalLink, Loader2, PlusCircle, XCircle } from 'lucide-react';
import { toast } from 'sonner';
import { FieldError, FieldLabel } from '~/components/admin/kit';
import { Button } from '~/components/ui/button';
import { CurrencyInput } from '~/components/ui/currency-input';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '~/components/ui/dialog';
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from '~/components/ui/sheet';
import { StatusBadge } from '~/components/ui/status-badge';
import { formatVnd, isTransferContentRequired, TOPUP_STATUS_META } from '~/lib/wallet';
import { CustomerPicker, Field, fmtDateTime, SheetSection, textareaCls } from './ops-ui';

export type TopupDetail = Awaited<ReturnType<typeof getTopupAdmin>>;
export const isOpenTopup = (s: string) => s === 'PENDING' || s === 'AWAITING_VERIFY';

export function CopyChip({ text, label }: { text: string; label: string }) {
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        navigator.clipboard?.writeText(text);
        toast.success(`Đã sao chép ${label}`);
      }}
      className="inline-flex cursor-pointer items-center gap-1.5 rounded-md bg-amber-50 px-2 py-0.5 font-mono text-[12px] font-bold text-amber-800 hover:bg-amber-100 dark:bg-amber-500/10 dark:text-amber-300"
      aria-label={`Sao chép ${label} ${text}`}
    >
      {text} <Copy className="h-3 w-3" />
    </button>
  );
}

export function TopupDetailSheet({
  open,
  onOpenChange,
  detail,
  onApprove,
  onReject,
  onCancel,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  detail: TopupDetail | null;
  onApprove: () => void;
  onReject: () => void;
  onCancel: () => void;
}) {
  const d = detail;
  const meta = d ? (TOPUP_STATUS_META[d.status] ?? { label: d.status, tone: 'neutral' as const }) : null;
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full gap-0 overflow-y-auto sm:max-w-lg">
        <SheetHeader className="border-line border-b px-5 py-4 dark:border-white/10">
          <SheetTitle className="flex flex-wrap items-center gap-2 font-mono text-[15px]">
            {d?.code ?? 'Lệnh nạp'}
            {d && meta && <StatusBadge status={d.status} label={meta.label} tone={meta.tone} />}
            {d?.isManualCredit && (
              <span className="bg-vca-50 text-vca-800 rounded-md px-2 py-0.5 font-sans text-[11px] font-semibold dark:bg-white/10 dark:text-white">
                Admin cộng tay
              </span>
            )}
          </SheetTitle>
          <SheetDescription>{d ? `Tạo lúc ${fmtDateTime(d.createdAt)}` : 'Đang tải chi tiết…'}</SheetDescription>
        </SheetHeader>
        {!d ? (
          <div className="space-y-3 p-5" aria-busy="true">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-24 animate-pulse rounded-2xl bg-gray-100 dark:bg-white/5" />
            ))}
          </div>
        ) : (
          <div className="space-y-4 p-5">
            <div className="bg-vca-50 rounded-2xl px-4 py-3 dark:bg-white/5">
              <p className="text-[12px] text-[#7a8196]">Số tiền yêu cầu nạp</p>
              <p className="text-text-main text-[24px] font-bold tabular-nums dark:text-white">{formatVnd(d.amount)}</p>
              {d.receivedAmount != null && (
                <p className="text-[12.5px] text-emerald-700 dark:text-emerald-400">
                  Đã cộng vào ví: {formatVnd(d.receivedAmount)}
                </p>
              )}
            </div>
            <SheetSection title="Khách hàng">
              <dl className="grid grid-cols-2 gap-3">
                <Field label="Họ tên">{d.userName}</Field>
                <Field label="Số dư ví hiện tại">{formatVnd(d.walletBalance)}</Field>
                <Field label="Email">{d.userEmail}</Field>
                <Field label="Điện thoại">{d.userPhone}</Field>
              </dl>
            </SheetSection>
            <SheetSection title="Chuyển khoản">
              <dl className="grid grid-cols-2 gap-3">
                <Field label="Nội dung chuyển khoản" className="col-span-2">
                  <CopyChip text={d.transferContent} label="nội dung CK" />
                </Field>
                <Field label="Ngân hàng nhận">{d.bankName}</Field>
                <Field label="Số tài khoản">{d.accountNo}</Field>
                <Field label="Chủ tài khoản" className="col-span-2">
                  {d.accountName}
                </Field>
                {d.customerNote && (
                  <Field label={d.isManualCredit ? 'Lý do cộng tay' : 'Khách ghi chú'} className="col-span-2">
                    {d.customerNote}
                  </Field>
                )}
              </dl>
            </SheetSection>
            <SheetSection title="Ảnh chứng từ">
              {d.proofUrl ? (
                <a
                  href={d.proofUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="group border-line block overflow-hidden rounded-xl border"
                >
                  <img src={d.proofUrl} alt="Ảnh chứng từ chuyển khoản" className="max-h-80 w-full bg-gray-50 object-contain" />
                  <span className="text-vca-700 dark:text-gold-300 flex items-center gap-1 px-3 py-2 text-[12px] group-hover:underline">
                    <ExternalLink className="h-3.5 w-3.5" /> Mở ảnh gốc
                  </span>
                </a>
              ) : (
                <p className="text-[12.5px] text-[#7a8196]">
                  Khách chưa gửi ảnh chứng từ. Hãy đối chiếu nội dung CK trong sao kê ngân hàng.
                </p>
              )}
            </SheetSection>
            <SheetSection title="Mốc thời gian">
              <dl className="grid grid-cols-2 gap-3">
                <Field label="Tạo lệnh">{fmtDateTime(d.createdAt)}</Field>
                <Field label="Khách báo đã CK">{d.customerConfirmedAt ? fmtDateTime(d.customerConfirmedAt) : null}</Field>
                <Field label="Xử lý lúc">{d.reviewedAt ? fmtDateTime(d.reviewedAt) : null}</Field>
                <Field label="Người xử lý">{d.reviewerName ? `${d.reviewerName}` : null}</Field>
                {d.rejectReason && (
                  <Field label={d.status === 'CANCELLED' ? 'Lý do hủy' : 'Lý do từ chối'} className="col-span-2">
                    <span className="text-red-600">{d.rejectReason}</span>
                  </Field>
                )}
              </dl>
            </SheetSection>
          </div>
        )}
        {d && isOpenTopup(d.status) && (
          <SheetFooter className="border-line bg-background sticky bottom-0 flex-row flex-wrap justify-between gap-2 border-t px-5 py-3 dark:border-white/10">
            <Button type="button" variant="ghost" className="text-[#6b7287]" onClick={onCancel}>
              Hủy lệnh
            </Button>
            <div className="flex gap-2">
              <Button type="button" variant="outline" className="text-red-600" onClick={onReject}>
                <XCircle className="mr-1.5 h-4 w-4" /> Từ chối
              </Button>
              <Button type="button" className="bg-emerald-600 text-white hover:bg-emerald-700" onClick={onApprove}>
                <CheckCircle2 className="mr-1.5 h-4 w-4" /> Đã nhận tiền
              </Button>
            </div>
          </SheetFooter>
        )}
      </SheetContent>
    </Sheet>
  );
}

/* ───────────── Approve (single) ───────────── */

type TopupLite = {
  id: string;
  code: string;
  amount: number;
  transferContent: string;
  userEmail: string | null;
  userName?: string | null;
};

export function ApproveTopupDialog({
  target,
  busy,
  onClose,
  run,
}: {
  target: TopupLite | null;
  busy: boolean;
  onClose: () => void;
  run: (p: Record<string, unknown>) => Promise<OpsActionResult>;
}) {
  const [amount, setAmount] = useState<number | undefined>(undefined);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    if (target) {
      setAmount(target.amount);
      setNote('');
      setError('');
    }
  }, [target]);
  const submit = async () => {
    if (!amount || amount <= 0) {
      setError('Nhập số tiền thực nhận trong sao kê (lớn hơn 0 ₫)');
      return;
    }
    const res = await run({ intent: 'approve', id: target!.id, receivedAmount: amount, note });
    if (res.ok) {
      toast.success(res.message);
      onClose();
    } else setError(res.message);
  };
  return (
    <Dialog open={Boolean(target)} onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Xác nhận đã nhận tiền</DialogTitle>
          <DialogDescription>
            {target && !isTransferContentRequired(target) ? (
              <>
                Lệnh này tạo khi không bắt buộc cú pháp: khách có thể ghi nội dung bất kỳ. Đối chiếu <b>số tiền</b> và{' '}
                <b>thời gian</b> giao dịch trong sao kê rồi mới cộng tiền. Cộng ví không hoàn tác được.
              </>
            ) : (
              <>
                Kiểm tra sao kê có giao dịch với nội dung <b className="font-mono">{target?.transferContent}</b> rồi mới cộng tiền.
                Cộng ví không hoàn tác được.
              </>
            )}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="bg-muted/50 rounded-xl p-3 text-[13px]">
            Khách <b>{target?.userName}</b> ({target?.userEmail}) yêu cầu nạp <b>{formatVnd(target?.amount ?? 0)}</b>
          </div>
          <div>
            <FieldLabel htmlFor="ap-amount" required hint="(sẽ cộng vào ví)">
              Số tiền thực nhận
            </FieldLabel>
            <CurrencyInput
              id="ap-amount"
              value={amount}
              onChange={(v) => {
                setAmount(v);
                setError('');
              }}
              aria-invalid={!!error}
            />
            {amount != null && target && amount !== target.amount && !error && (
              <p className="mt-1 text-[12px] text-amber-700">
                Khác số khách yêu cầu ({formatVnd(target.amount)}). Ví sẽ được cộng đúng {formatVnd(amount)}.
              </p>
            )}
            <FieldError>{error}</FieldError>
          </div>
          <div>
            <FieldLabel htmlFor="ap-note" hint="(chỉ quản trị thấy)">
              Ghi chú nội bộ
            </FieldLabel>
            <textarea
              id="ap-note"
              rows={2}
              className={textareaCls}
              value={note}
              maxLength={300}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>
        </div>
        <DialogFooter className="gap-2">
          <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
            Để sau
          </Button>
          <Button type="button" disabled={busy} onClick={submit} className="bg-emerald-600 text-white hover:bg-emerald-700">
            {busy ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <CheckCircle2 className="mr-1.5 h-4 w-4" />}
            Cộng {formatVnd(amount ?? 0)} vào ví
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ───────────── Reject / cancel (reason) ───────────── */

export function ReasonDialog({
  open,
  title,
  description,
  label,
  required,
  confirmLabel,
  placeholder,
  busy,
  onClose,
  onSubmit,
}: {
  open: boolean;
  title: string;
  description: string;
  label: string;
  required: boolean;
  confirmLabel: string;
  placeholder?: string;
  busy: boolean;
  onClose: () => void;
  onSubmit: (reason: string) => Promise<string | void>;
}) {
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    if (open) {
      setReason('');
      setError('');
    }
  }, [open]);
  const submit = async () => {
    if (required && reason.trim().length < 3) {
      setError('Nhập lý do (tối thiểu 3 ký tự) — khách sẽ thấy lý do này');
      return;
    }
    const err = await onSubmit(reason.trim());
    if (err) setError(err);
  };
  return (
    <Dialog open={open} onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <div>
          <FieldLabel htmlFor="reason-input" required={required} hint={required ? undefined : '(không bắt buộc)'}>
            {label}
          </FieldLabel>
          <textarea
            id="reason-input"
            rows={3}
            className={textareaCls}
            value={reason}
            maxLength={300}
            placeholder={placeholder}
            aria-invalid={!!error}
            onChange={(e) => {
              setReason(e.target.value);
              setError('');
            }}
          />
          <FieldError>{error}</FieldError>
        </div>
        <DialogFooter className="gap-2">
          <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
            Quay lại
          </Button>
          <Button type="button" variant="destructive" disabled={busy} onClick={submit}>
            {busy && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}
            {confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ───────────── Manual credit ───────────── */

export function ManualCreditSheet({
  open,
  onOpenChange,
  busy,
  run,
  onDone,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  busy: boolean;
  run: (p: Record<string, unknown>) => Promise<OpsActionResult>;
  onDone: (id?: string) => void;
}) {
  const [customer, setCustomer] = useState<CustomerOption | null>(null);
  const [amount, setAmount] = useState<number | undefined>(undefined);
  const [reason, setReason] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [confirming, setConfirming] = useState(false);
  useEffect(() => {
    if (open) {
      setCustomer(null);
      setAmount(undefined);
      setReason('');
      setErrors({});
      setConfirming(false);
    }
  }, [open]);

  const validate = () => {
    const e: Record<string, string> = {};
    if (!customer) e.userId = 'Chọn khách hàng cần cộng tiền';
    if (!amount || amount <= 0) e.amount = 'Nhập số tiền cần cộng (lớn hơn 0 ₫)';
    if (reason.trim().length < 5) e.reason = 'Ghi lý do (tối thiểu 5 ký tự), ví dụ: "Khách CK thiếu nội dung, đã đối chiếu sao kê"';
    setErrors(e);
    if (Object.keys(e).length) document.getElementById(`mc-${Object.keys(e)[0]}`)?.focus();
    return Object.keys(e).length === 0;
  };

  const submit = async () => {
    const res = await run({ intent: 'manualCredit', userId: customer!.id, amount, reason });
    if (res.ok) {
      toast.success(res.message);
      onDone(res.id);
    } else {
      setConfirming(false);
      setErrors(res.fieldErrors ?? { form: res.message });
    }
  };

  return (
    <Sheet open={open} onOpenChange={(o) => !busy && onOpenChange(o)}>
      <SheetContent className="w-full gap-0 overflow-y-auto sm:max-w-md">
        <SheetHeader className="border-line border-b px-5 py-4 dark:border-white/10">
          <SheetTitle>Cộng tiền vào ví khách</SheetTitle>
          <SheetDescription>
            Dùng khi khách đã chuyển khoản nhưng không tạo lệnh nạp, hoặc cần bù tiền. Ghi nhận như một lệnh nạp đã duyệt, có trong
            lịch sử ví và nhật ký.
          </SheetDescription>
        </SheetHeader>
        <form
          noValidate
          className="space-y-4 p-5"
          onSubmit={(e) => {
            e.preventDefault();
            if (validate()) setConfirming(true);
          }}
        >
          {errors.form && (
            <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-[13px] text-red-700">
              {errors.form}
            </div>
          )}
          <div>
            <FieldLabel htmlFor="mc-userId" required>
              Khách hàng
            </FieldLabel>
            <CustomerPicker
              id="mc-userId"
              value={customer}
              onChange={(c) => {
                setCustomer(c);
                setErrors((x) => ({ ...x, userId: '' }));
              }}
              invalid={!!errors.userId}
            />
            <FieldError>{errors.userId}</FieldError>
          </div>
          <div>
            <FieldLabel htmlFor="mc-amount" required>
              Số tiền cộng
            </FieldLabel>
            <CurrencyInput
              id="mc-amount"
              value={amount}
              onChange={(v) => {
                setAmount(v);
                setErrors((x) => ({ ...x, amount: '' }));
              }}
              aria-invalid={!!errors.amount}
            />
            <FieldError>{errors.amount}</FieldError>
          </div>
          <div>
            <FieldLabel htmlFor="mc-reason" required count={reason.length} max={300}>
              Lý do
            </FieldLabel>
            <textarea
              id="mc-reason"
              rows={3}
              maxLength={300}
              className={textareaCls}
              value={reason}
              aria-invalid={!!errors.reason}
              onChange={(e) => {
                setReason(e.target.value);
                setErrors((x) => ({ ...x, reason: '' }));
              }}
              placeholder="VD: Khách CK 500.000 ₫ lúc 10:20 nhưng ghi sai nội dung"
            />
            <FieldError>{errors.reason}</FieldError>
            <p className="mt-1 text-[11.5px] text-[#7a8196]">Khách sẽ nhận thông báo "Nạp ví thành công".</p>
          </div>
          {confirming && customer && amount ? (
            <div
              role="alert"
              className="space-y-3 rounded-xl border border-amber-300 bg-amber-50 p-3 text-[13px] text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200"
            >
              <p>
                Cộng <b>{formatVnd(amount)}</b> vào ví <b>{customer.name}</b> ({customer.email}). Số dư sẽ thành{' '}
                <b>{formatVnd(customer.walletBalance + amount)}</b>. Không hoàn tác được.
              </p>
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => setConfirming(false)}>
                  Sửa lại
                </Button>
                <Button
                  type="button"
                  size="sm"
                  disabled={busy}
                  onClick={submit}
                  className="bg-emerald-600 text-white hover:bg-emerald-700"
                >
                  {busy && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}
                  Xác nhận cộng tiền
                </Button>
              </div>
            </div>
          ) : (
            <SheetFooter className="flex-row justify-end gap-2 px-0 pb-0">
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                Hủy bỏ
              </Button>
              <Button type="submit">
                <PlusCircle className="mr-1.5 h-4 w-4" /> Tiếp tục
              </Button>
            </SheetFooter>
          )}
        </form>
      </SheetContent>
    </Sheet>
  );
}
