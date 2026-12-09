import type { OrderStatusCode, PaymentStatusCode } from '~/lib/order-status';
import { useEffect, useRef, useState } from 'react';
import { useFetcher } from 'react-router';
import { ArrowRight, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { RequiredMark } from '~/components/admin/kit';
import { Button } from '~/components/ui/button';
import { ConfirmDialog } from '~/components/ui/confirm-dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '~/components/ui/select';
import {
  describeAdminTransition,
  describePaymentChange,
  nextOrderStatus,
  ORDER_STATUS_META,
  ORDER_STATUSES,
  PAYMENT_STATUS_META,
  PAYMENT_STATUSES,
} from '~/lib/order-status';
import { cn } from '~/lib/utils';

export type OrderActionResult = { ok: boolean; message: string };

type Pending =
  | { kind: 'status'; to: OrderStatusCode; needsReason: boolean; message: string; destructive: boolean; askTracking: boolean }
  | { kind: 'payment'; to: PaymentStatusCode; needsReason: boolean; message: string; destructive: boolean };

const fieldCls =
  'mt-1.5 block w-full rounded-xl border border-line bg-white px-3 py-2 text-[13.5px] text-text-main outline-none focus:border-vca-500/50 focus:ring-4 focus:ring-vca-500/10 dark:bg-white/[0.03]';

/**
 * Status + payment dropdowns for one order. Any status is allowed; cancelling, going backwards
 * and reopening ask for a confirmation and a reason (rules in ~/lib/order-status).
 */
export function OrderStatusControls({
  order,
  compact,
}: {
  order: { id: string; orderNumber: string; status: string; paymentStatus: string; trackingCode?: string | null };
  compact?: boolean;
}) {
  const fetcher = useFetcher<OrderActionResult>();
  const busy = fetcher.state !== 'idle';
  const [pending, setPending] = useState<Pending | null>(null);
  const [reason, setReason] = useState('');
  const [tracking, setTracking] = useState(order.trackingCode ?? '');
  const [reasonError, setReasonError] = useState('');
  const reasonRef = useRef<HTMLTextAreaElement>(null);
  const status = order.status as OrderStatusCode;
  const payment = order.paymentStatus as PaymentStatusCode;
  const next = nextOrderStatus(status);

  useEffect(() => {
    if (fetcher.state !== 'idle' || !fetcher.data) return;
    if (fetcher.data.ok) {
      toast.success(fetcher.data.message);
      setPending(null);
    } else {
      toast.error(fetcher.data.message);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fetcher.state, fetcher.data]);

  const send = (body: Record<string, unknown>) =>
    fetcher.submit(body as any, { method: 'post', action: `/admin/orders/${order.id}`, encType: 'application/json' });

  const pickStatus = (to: OrderStatusCode) => {
    const t = describeAdminTransition(status, to);
    if (!t.allowed) return;
    if (t.needsConfirm || to === 'SHIPPED') {
      setReason('');
      setReasonError('');
      setTracking(order.trackingCode ?? '');
      setPending({
        kind: 'status',
        to,
        needsReason: t.needsReason,
        message: t.message,
        destructive: t.kind === 'cancel',
        askTracking: to === 'SHIPPED',
      });
      return;
    }
    send({ intent: 'status', to });
  };

  const pickPayment = (to: PaymentStatusCode) => {
    const c = describePaymentChange(payment, to);
    if (!c.allowed) return;
    if (c.needsConfirm) {
      setReason('');
      setReasonError('');
      setPending({
        kind: 'payment',
        to,
        needsReason: c.needsReason,
        message: c.message,
        destructive: to === 'REFUNDED' || to === 'FAILED',
      });
      return;
    }
    send({ intent: 'payment', to });
  };

  const confirm = () => {
    if (!pending) return;
    if (pending.needsReason && !reason.trim()) {
      setReasonError('Nhập lý do để lưu lại trong lịch sử đơn');
      reasonRef.current?.focus();
      return;
    }
    if (pending.kind === 'status') send({ intent: 'status', to: pending.to, note: reason.trim(), trackingCode: tracking.trim() });
    else send({ intent: 'payment', to: pending.to, note: reason.trim() });
  };

  const title =
    pending?.kind === 'status'
      ? pending.destructive
        ? `Hủy đơn #${order.orderNumber}?`
        : `Chuyển đơn sang "${ORDER_STATUS_META[pending.to].label}"?`
      : pending
        ? `Đổi thanh toán sang "${PAYMENT_STATUS_META[pending.to].label}"?`
        : '';

  return (
    <div className={cn('space-y-3', compact && 'space-y-2.5')}>
      <div className={cn('grid gap-3', compact ? 'grid-cols-2' : 'grid-cols-1 sm:grid-cols-2')}>
        <label className="text-text-main block text-[12.5px] font-semibold">
          Trạng thái đơn
          <Select value={status} onValueChange={(v) => pickStatus(v as OrderStatusCode)} disabled={busy}>
            <SelectTrigger className="mt-1.5 w-full rounded-xl" aria-label="Đổi trạng thái đơn">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {ORDER_STATUSES.map((s) => (
                <SelectItem key={s} value={s} className="cursor-pointer">
                  <span className="flex flex-col">
                    <span>{ORDER_STATUS_META[s].label}</span>
                  </span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </label>
        <label className="text-text-main block text-[12.5px] font-semibold">
          Thanh toán
          <Select value={payment} onValueChange={(v) => pickPayment(v as PaymentStatusCode)} disabled={busy}>
            <SelectTrigger className="mt-1.5 w-full rounded-xl" aria-label="Đổi trạng thái thanh toán">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {PAYMENT_STATUSES.map((s) => (
                <SelectItem key={s} value={s} className="cursor-pointer">
                  {PAYMENT_STATUS_META[s].label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </label>
      </div>

      {payment === 'AWAITING_VERIFY' && (
        <div className="rounded-xl border border-sky-200 bg-sky-50 p-3 text-[12.5px] text-sky-800 dark:border-sky-500/20 dark:bg-sky-500/10 dark:text-sky-200">
          Khách báo đã chuyển khoản. Kiểm tra tài khoản ngân hàng rồi chọn:
          <div className="mt-2 flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              disabled={busy}
              onClick={() => pickPayment('PAID')}
              className="h-8 cursor-pointer rounded-lg bg-emerald-600 text-white hover:bg-emerald-700"
            >
              Đã nhận tiền
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() => pickPayment('FAILED')}
              className="h-8 cursor-pointer rounded-lg bg-white dark:bg-white/5"
            >
              Chưa nhận được tiền
            </Button>
          </div>
        </div>
      )}

      {next && (
        <Button
          type="button"
          onClick={() => pickStatus(next)}
          disabled={busy}
          className="bg-vca-700 hover:bg-vca-800 w-full cursor-pointer gap-1.5 rounded-xl font-semibold text-white"
        >
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowRight className="h-4 w-4" />}
          Chuyển sang “{ORDER_STATUS_META[next].label}”
        </Button>
      )}
      {busy && (
        <p className="text-[12px] text-[#7a8196]" role="status" aria-live="polite">
          Đang lưu…
        </p>
      )}

      <ConfirmDialog
        open={!!pending}
        onOpenChange={(o) => !o && !busy && setPending(null)}
        title={title}
        variant={pending?.destructive ? 'destructive' : 'default'}
        loading={busy}
        confirmLabel={pending?.kind === 'status' && pending.destructive ? 'Hủy đơn' : 'Lưu thay đổi'}
        cancelLabel="Quay lại"
        onConfirm={confirm}
        description={
          <>
            <span className="block">{pending?.message}</span>
            {pending?.kind === 'status' && pending.askTracking && (
              <label className="text-text-main mt-3 block text-[13px] font-semibold">
                Mã vận đơn <span className="font-normal text-[#7a8196]">(nên có để khách tra cứu)</span>
                <input
                  value={tracking}
                  onChange={(e) => setTracking(e.target.value)}
                  maxLength={80}
                  placeholder="VD: GHN-8839201"
                  className={fieldCls}
                />
              </label>
            )}
            <label className="text-text-main mt-3 block text-[13px] font-semibold">
              {pending?.needsReason ? 'Lý do' : 'Ghi chú'}
              {pending?.needsReason ? <RequiredMark /> : <span className="font-normal text-[#7a8196]"> (không bắt buộc)</span>}
              <textarea
                ref={reasonRef}
                rows={3}
                maxLength={500}
                value={reason}
                aria-invalid={!!reasonError || undefined}
                onChange={(e) => {
                  setReason(e.target.value);
                  if (reasonError && e.target.value.trim()) setReasonError('');
                }}
                placeholder={
                  pending?.kind === 'status' && pending.destructive
                    ? 'VD: Khách đổi ý, không liên lạc được…'
                    : 'Lý do sẽ được ghi vào lịch sử đơn'
                }
                className={cn(fieldCls, 'resize-y', reasonError && 'border-red-400')}
              />
            </label>
            {reasonError && (
              <span role="alert" className="mt-1 block text-[12px] font-medium text-red-500">
                {reasonError}
              </span>
            )}
          </>
        }
      />
    </div>
  );
}
