import type { ReactNode } from 'react';
import type { OrderActionResult } from './OrderStatusControls';
import { useEffect, useState } from 'react';
import { Link, useFetcher } from 'react-router';
import { ExternalLink, ImageOff, Mail, MapPin, Phone, StickyNote, Truck, User } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '~/components/ui/button';
import { ORDER_STATUS_META, orderEventLabel, orderStatusMeta, paymentMethodLabel, paymentStatusMeta } from '~/lib/order-status';
import { cn } from '~/lib/utils';
import { fmtDateTime, OrderStatusBadge, PaymentStatusBadge, vnd } from './OrderBadges';
import { OrderStatusControls } from './OrderStatusControls';

/** Shape returned by getAdminOrderDetail (serialized). */
export interface OrderDetailData {
  id: string;
  orderNumber: string;
  userId: string | null;
  customerName: string;
  customerEmail: string | null;
  customerPhone: string | null;
  address: string | null;
  shippingProvince?: string | null;
  shippingDistrict?: string | null;
  shippingWard?: string | null;
  note: string | null;
  subtotal: number;
  discount: number | null;
  shipping: number | null;
  total: number;
  status: string;
  paymentMethod: string | null;
  paymentStatus: string;
  paymentProofUrl: string | null;
  paymentVerifiedAt: string | null;
  trackingCode: string | null;
  cancelledReason: string | null;
  cancelledAt: string | null;
  paidAt: string | null;
  createdAt: string;
  account: { id: string; name: string; email: string; phone: string; avatar: string | null } | null;
  items: {
    id: string;
    productId: string | null;
    productName: string;
    variantLabel: string | null;
    variantSku?: string | null;
    price: number;
    quantity: number;
    lineTotal: number;
    image: string | null;
    productSlug?: string | null;
  }[];
  events: {
    id: string;
    eventType: string;
    fromStatus: string | null;
    toStatus: string | null;
    note: string | null;
    createdAt: string;
    actorName: string | null;
    actorEmail: string | null;
  }[];
}

function Section({
  title,
  icon,
  children,
  actions,
}: {
  title: string;
  icon?: ReactNode;
  children: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <section className="border-line rounded-2xl border bg-white p-4 dark:border-white/10 dark:bg-[#171c22]">
      <header className="mb-3 flex items-center justify-between gap-2">
        <h3 className="text-text-main flex items-center gap-1.5 text-[13.5px] font-bold">
          {icon}
          {title}
        </h3>
        {actions}
      </header>
      {children}
    </section>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3 py-1 text-[13px]">
      <span className="shrink-0 text-[#7a8196]">{label}</span>
      <span className="text-text-main text-right font-medium">{children}</span>
    </div>
  );
}

function TrackingEditor({ orderId, value }: { orderId: string; value: string | null }) {
  const fetcher = useFetcher<OrderActionResult>();
  const [code, setCode] = useState(value ?? '');
  useEffect(() => setCode(value ?? ''), [value]);
  useEffect(() => {
    if (fetcher.state === 'idle' && fetcher.data) {
      if (fetcher.data.ok) toast.success(fetcher.data.message);
      else toast.error(fetcher.data.message);
    }
  }, [fetcher.state, fetcher.data]);
  const dirty = code.trim() !== (value ?? '');
  return (
    <form
      className="mt-2 flex gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        fetcher.submit(
          { intent: 'tracking', trackingCode: code.trim() },
          { method: 'post', action: `/admin/orders/${orderId}`, encType: 'application/json' },
        );
      }}
    >
      <label className="sr-only" htmlFor={`trk-${orderId}`}>
        Mã vận đơn
      </label>
      <input
        id={`trk-${orderId}`}
        value={code}
        onChange={(e) => setCode(e.target.value)}
        maxLength={80}
        placeholder="Nhập mã vận đơn"
        className="border-line focus:border-vca-500/50 focus:ring-vca-500/10 h-9 min-w-0 flex-1 rounded-xl border bg-white px-3 text-[13px] outline-none focus:ring-4 dark:bg-white/[0.03]"
      />
      {dirty && (
        <Button type="submit" size="sm" disabled={fetcher.state !== 'idle'} className="h-9 cursor-pointer rounded-xl">
          Lưu
        </Button>
      )}
    </form>
  );
}

function eventTitle(ev: OrderDetailData['events'][number]) {
  if (ev.eventType === 'payment_changed') {
    return `Thanh toán: ${paymentStatusMeta(ev.fromStatus).label} → ${paymentStatusMeta(ev.toStatus).label}`;
  }
  if ((ev.eventType === 'status_changed' || ev.eventType === 'cancelled') && ev.toStatus) {
    return ev.fromStatus
      ? `${orderStatusMeta(ev.fromStatus).label} → ${orderStatusMeta(ev.toStatus).label}`
      : orderStatusMeta(ev.toStatus).label;
  }
  return orderEventLabel(ev.eventType);
}

export function OrderTimeline({ events }: { events: OrderDetailData['events'] }) {
  if (!events.length) return <p className="text-[13px] text-[#7a8196]">Chưa có lịch sử xử lý.</p>;
  return (
    <ol className="border-line relative space-y-4 border-l-2 pl-4 dark:border-white/10">
      {events.map((ev) => {
        const tone =
          ev.eventType === 'cancelled'
            ? 'bg-red-500'
            : ev.toStatus && ORDER_STATUS_META[ev.toStatus as keyof typeof ORDER_STATUS_META]?.tone === 'success'
              ? 'bg-emerald-500'
              : 'bg-vca-500';
        return (
          <li key={ev.id} className="relative text-[13px]">
            <span
              className={cn('absolute top-1.5 -left-[22px] h-2.5 w-2.5 rounded-full ring-4 ring-white dark:ring-[#171c22]', tone)}
              aria-hidden="true"
            />
            <div className="text-text-main font-semibold">{eventTitle(ev)}</div>
            {ev.note && <div className="mt-0.5 whitespace-pre-line text-[#4f566b] dark:text-gray-300">{ev.note}</div>}
            <div className="mt-0.5 text-[12px] text-[#7a8196]">
              {fmtDateTime(ev.createdAt)}
              {(ev.actorName || ev.actorEmail) && <> · {ev.actorName || ev.actorEmail}</>}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

/** Full order detail; used in the side sheet (compact) and on /admin/orders/:id. */
export function OrderDetailView({ order, compact }: { order: OrderDetailData; compact?: boolean }) {
  const itemCount = order.items.reduce((s, i) => s + i.quantity, 0);
  const shippingLines = [order.address].filter(Boolean).join(', ');

  const customer = (
    <Section title="Khách hàng" icon={<User className="text-vca-600 h-4 w-4" />}>
      <div className="space-y-1.5 text-[13px]">
        <div className="text-text-main text-[14px] font-bold">{order.customerName}</div>
        {order.customerPhone && (
          <a href={`tel:${order.customerPhone}`} className="text-text-main flex items-center gap-1.5 hover:underline">
            <Phone className="h-3.5 w-3.5 text-[#7a8196]" /> {order.customerPhone}
          </a>
        )}
        {order.customerEmail && (
          <a href={`mailto:${order.customerEmail}`} className="text-text-main flex items-center gap-1.5 break-all hover:underline">
            <Mail className="h-3.5 w-3.5 text-[#7a8196]" /> {order.customerEmail}
          </a>
        )}
        <div className="pt-1 text-[12.5px] text-[#7a8196]">
          {order.account ? (
            <>
              Tài khoản:{' '}
              <Link
                to={`/admin/users?q=${encodeURIComponent(order.account.email)}`}
                className="text-vca-700 dark:text-gold-300 font-semibold hover:underline"
              >
                {order.account.name} ({order.account.email})
              </Link>
            </>
          ) : (
            'Khách lẻ, không có tài khoản'
          )}
        </div>
      </div>
    </Section>
  );

  const shipping = (
    <Section title="Giao hàng" icon={<MapPin className="text-vca-600 h-4 w-4" />}>
      <p className="text-text-main text-[13px] leading-relaxed">{shippingLines || 'Chưa có địa chỉ'}</p>
      <div className="text-text-main mt-3 flex items-center gap-1.5 text-[12.5px] font-semibold">
        <Truck className="h-3.5 w-3.5 text-[#7a8196]" /> Mã vận đơn
      </div>
      <TrackingEditor orderId={order.id} value={order.trackingCode} />
    </Section>
  );

  const items = (
    <Section title={`Sản phẩm (${itemCount})`}>
      <ul className="divide-line divide-y dark:divide-white/10">
        {order.items.map((it) => (
          <li key={it.id} className="flex items-center gap-3 py-2.5">
            <div className="border-line h-12 w-12 shrink-0 overflow-hidden rounded-lg border bg-[#f4f5f8] dark:border-white/10 dark:bg-white/5">
              {it.image ? (
                <img src={it.image} alt="" className="h-full w-full object-cover" loading="lazy" />
              ) : (
                <div className="grid h-full w-full place-items-center text-[#9aa1b3]">
                  <ImageOff className="h-4 w-4" />
                </div>
              )}
            </div>
            <div className="min-w-0 flex-1 text-[13px]">
              <div className="text-text-main line-clamp-2 font-semibold">{it.productName}</div>
              {it.variantLabel && <div className="text-[12px] text-[#7a8196]">Phiên bản: {it.variantLabel}</div>}
              <div className="text-[12px] text-[#7a8196] tabular-nums">
                {it.quantity} × {vnd(it.price)}
              </div>
            </div>
            <div className="text-text-main text-right text-[13px] font-bold tabular-nums">{vnd(it.lineTotal)}</div>
          </li>
        ))}
      </ul>
      <div className="border-line mt-2 space-y-0.5 border-t pt-2 dark:border-white/10">
        <Row label="Tiền hàng">{vnd(order.subtotal)}</Row>
        <Row label="Phí giao hàng">{vnd(order.shipping)}</Row>
        <Row label="Giảm giá">{order.discount ? `− ${vnd(order.discount)}` : vnd(0)}</Row>
        <div className="text-text-main flex items-center justify-between pt-1.5 text-[15px] font-black">
          <span>Khách cần trả</span>
          <span className="tabular-nums">{vnd(order.total)}</span>
        </div>
      </div>
    </Section>
  );

  const payment = (
    <Section title="Thanh toán">
      <Row label="Cách thanh toán">{paymentMethodLabel(order.paymentMethod)}</Row>
      <Row label="Tình trạng">
        <PaymentStatusBadge status={order.paymentStatus} />
      </Row>
      {order.paidAt && <Row label="Nhận tiền lúc">{fmtDateTime(order.paidAt)}</Row>}
      <div className="mt-2">
        <div className="text-[12.5px] text-[#7a8196]">Ảnh chứng từ chuyển khoản</div>
        {order.paymentProofUrl ? (
          <a
            href={order.paymentProofUrl}
            target="_blank"
            rel="noreferrer"
            className="border-line mt-1.5 block overflow-hidden rounded-xl border dark:border-white/10"
          >
            <img
              src={order.paymentProofUrl}
              alt="Chứng từ chuyển khoản"
              className="max-h-64 w-full bg-[#f4f5f8] object-contain dark:bg-white/5"
            />
          </a>
        ) : (
          <p className="text-text-main mt-1 text-[13px]">Khách chưa gửi ảnh.</p>
        )}
      </div>
    </Section>
  );

  const notes = (order.note || order.cancelledReason) && (
    <Section title="Ghi chú" icon={<StickyNote className="text-vca-600 h-4 w-4" />}>
      {order.note && <p className="text-text-main text-[13px] whitespace-pre-line">{order.note}</p>}
      {order.cancelledReason && (
        <p className="mt-2 rounded-xl bg-red-50 p-2.5 text-[13px] text-red-700 dark:bg-red-500/10 dark:text-red-300">
          Lý do hủy: {order.cancelledReason}
          {order.cancelledAt && <span className="block text-[12px] opacity-80">{fmtDateTime(order.cancelledAt)}</span>}
        </p>
      )}
    </Section>
  );

  const controls = (
    <Section title="Xử lý đơn">
      <OrderStatusControls order={order} compact={compact} />
    </Section>
  );

  const timeline = (
    <Section title="Lịch sử xử lý">
      <OrderTimeline events={order.events} />
    </Section>
  );

  const header = (
    <div className="flex flex-wrap items-center gap-2">
      <OrderStatusBadge status={order.status} />
      <PaymentStatusBadge status={order.paymentStatus} />
      <span className="text-[12.5px] text-[#7a8196]">Đặt lúc {fmtDateTime(order.createdAt)}</span>
    </div>
  );

  if (compact) {
    return (
      <div className="space-y-3">
        {header}
        {controls}
        {customer}
        {items}
        {shipping}
        {payment}
        {notes}
        {timeline}
        <Button asChild variant="outline" className="w-full rounded-xl">
          <Link to={`/admin/orders/${order.id}`}>
            Mở trang chi tiết đầy đủ <ExternalLink className="ml-1.5 h-3.5 w-3.5" />
          </Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {header}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-7">
          {items}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {customer}
            {shipping}
          </div>
          {notes}
        </div>
        <div className="space-y-4 lg:col-span-5">
          {controls}
          {payment}
          {timeline}
        </div>
      </div>
    </div>
  );
}
