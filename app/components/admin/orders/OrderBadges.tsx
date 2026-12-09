import { StatusBadge } from '~/components/ui/status-badge';
import { orderStatusMeta, paymentStatusMeta } from '~/lib/order-status';

export function OrderStatusBadge({ status, className }: { status: string; className?: string }) {
  const m = orderStatusMeta(status);
  return <StatusBadge status={status} label={m.label} tone={m.tone} title={m.hint} className={className} />;
}

export function PaymentStatusBadge({ status, className }: { status: string; className?: string }) {
  const m = paymentStatusMeta(status);
  return <StatusBadge status={status} label={m.label} tone={m.tone} title={m.hint} className={className} />;
}

export const vnd = (n: number | null | undefined) => `${Number(n ?? 0).toLocaleString('vi-VN')} ₫`;

export const fmtDateTime = (v: string | number | Date | null | undefined) =>
  v
    ? new Date(v).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' })
    : '—';
