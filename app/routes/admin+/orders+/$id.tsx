import type { Route } from './+types/$id';
import type { OrderDetailData } from '~/components/admin/orders/OrderDetailView';
import { data, isRouteErrorResponse, Link, useRouteError } from 'react-router';
import { ChevronLeft, PackageX, Printer } from 'lucide-react';
import { getDb } from '~/.server/db';
import { requireAdminSession } from '~/.server/guard';
import { recordAuditLog } from '~/.server/services/audit-log.service';
import {
  adminChangeOrderStatus,
  adminChangePaymentStatus,
  adminUpdateTrackingCode,
  getAdminOrderDetail,
} from '~/.server/services/order.service';
import { OrderDetailView } from '~/components/admin/orders/OrderDetailView';
import { Button } from '~/components/ui/button';
import { isOrderStatus, isPaymentStatus, ORDER_STATUS_META, PAYMENT_STATUS_META } from '~/lib/order-status';

export async function loader({ request, context, params }: Route.LoaderArgs) {
  const { headers } = await requireAdminSession(request, context);
  const db = getDb(context);
  const order = await getAdminOrderDetail(db, params.id);
  // Returned (not thrown) so the quick-view sheet on the list can show its own error state.
  if (!order) return data({ order: null, error: 'Không tìm thấy đơn hàng' }, { status: 404, ...(headers ? { headers } : {}) });
  return data({ order, error: null }, headers ? { headers } : undefined);
}

type ActionBody = { intent?: string; to?: string; note?: string; trackingCode?: string };

export async function action({ request, context, params }: Route.ActionArgs) {
  const { user } = await requireAdminSession(request, context);
  const db = getDb(context);
  let body: ActionBody;
  try {
    body = (await request.json()) as ActionBody;
  } catch {
    return data({ ok: false, message: 'Dữ liệu gửi lên không hợp lệ' }, { status: 400 });
  }
  const audit = (action: string, summary: string, metadata: Record<string, unknown>) =>
    recordAuditLog(db as any, {
      actorId: user.id,
      actorEmail: user.email,
      action,
      resource: 'orders',
      resourceId: params.id,
      summary,
      metadata,
      ip: request.headers.get('cf-connecting-ip'),
    });

  try {
    if (body.intent === 'status') {
      if (!isOrderStatus(body.to)) return data({ ok: false, message: 'Trạng thái không hợp lệ' }, { status: 400 });
      const r = await adminChangeOrderStatus(db, params.id, body.to, user.id, { note: body.note, trackingCode: body.trackingCode });
      const label = ORDER_STATUS_META[r.toStatus].label;
      await audit('ORDER_STATUS_CHANGED', `Đơn #${r.orderNumber}: ${ORDER_STATUS_META[r.fromStatus].label} → ${label}`, {
        from: r.fromStatus,
        to: r.toStatus,
        note: body.note ?? null,
      });
      return data({ ok: true, message: `Đơn #${r.orderNumber} đã chuyển sang “${label}”` });
    }
    if (body.intent === 'payment') {
      if (!isPaymentStatus(body.to)) return data({ ok: false, message: 'Trạng thái thanh toán không hợp lệ' }, { status: 400 });
      const r = await adminChangePaymentStatus(db, params.id, body.to, user.id, { note: body.note });
      const label = PAYMENT_STATUS_META[r.toPayment].label;
      await audit(
        'ORDER_PAYMENT_CHANGED',
        `Đơn #${r.orderNumber}: thanh toán ${PAYMENT_STATUS_META[r.fromPayment].label} → ${label}`,
        {
          from: r.fromPayment,
          to: r.toPayment,
          note: body.note ?? null,
        },
      );
      return data({ ok: true, message: `Đơn #${r.orderNumber}: ${label}` });
    }
    if (body.intent === 'tracking') {
      const r = await adminUpdateTrackingCode(db, params.id, String(body.trackingCode ?? ''), user.id);
      if (r.changed)
        await audit('ORDER_TRACKING_UPDATED', `Đơn #${r.orderNumber}: cập nhật mã vận đơn`, {
          trackingCode: body.trackingCode ?? '',
        });
      return data({ ok: true, message: r.changed ? 'Đã lưu mã vận đơn' : 'Mã vận đơn không đổi' });
    }
    return data({ ok: false, message: 'Thao tác không được hỗ trợ' }, { status: 400 });
  } catch (err: any) {
    const status = Number(err?.statusCode) || 500;
    return data({ ok: false, message: status < 500 ? err.message : 'Có lỗi khi lưu, vui lòng thử lại' }, { status });
  }
}

export const meta: Route.MetaFunction = (args: { data?: unknown }) => {
  const order = (args.data as { order?: { orderNumber: string } | null } | undefined)?.order;
  return [{ title: `${order ? `Đơn #${order.orderNumber}` : 'Chi tiết đơn hàng'} — VCA TCG Admin` }];
};

export default function AdminOrderDetailPage({ loaderData }: Route.ComponentProps) {
  const { order } = loaderData as unknown as { order: OrderDetailData | null };

  if (!order) {
    return (
      <div className="border-line mx-auto max-w-md rounded-2xl border bg-white p-8 text-center dark:border-white/10 dark:bg-[#171c22]">
        <PackageX className="mx-auto mb-3 h-10 w-10 text-[#9aa1b3]" />
        <h1 className="text-text-main text-[16px] font-bold">Không tìm thấy đơn hàng</h1>
        <p className="mt-1 text-[13px] text-[#7a8196]">Đơn có thể đã bị xoá hoặc đường dẫn không đúng.</p>
        <Button asChild className="mt-4 rounded-xl">
          <Link to="/admin/orders">Về danh sách đơn hàng</Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-5 pb-10">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Button variant="ghost" size="sm" asChild className="rounded-xl">
            <Link to="/admin/orders">
              <ChevronLeft className="mr-1 h-4 w-4" /> Danh sách đơn hàng
            </Link>
          </Button>
          <h1 className="text-text-main text-xl font-black">Đơn hàng #{order.orderNumber}</h1>
        </div>
        <Button type="button" variant="outline" size="sm" className="cursor-pointer rounded-xl" onClick={() => window.print()}>
          <Printer className="mr-1.5 h-4 w-4" /> In đơn
        </Button>
      </div>
      <OrderDetailView order={order} />
    </div>
  );
}

export function ErrorBoundary() {
  const error = useRouteError();
  return (
    <div className="mx-auto max-w-md rounded-2xl border border-red-200 bg-red-50 p-6 text-center text-[13px] text-red-700 dark:border-red-500/20 dark:bg-red-500/10 dark:text-red-300">
      <p className="font-semibold">Không tải được đơn hàng.</p>
      <p className="mt-1 opacity-80">
        {isRouteErrorResponse(error) ? error.statusText || error.data : 'Vui lòng thử lại sau ít phút.'}
      </p>
      <div className="mt-4 flex justify-center gap-2">
        <Button type="button" variant="outline" className="cursor-pointer rounded-xl" onClick={() => window.location.reload()}>
          Tải lại
        </Button>
        <Button asChild className="rounded-xl">
          <Link to="/admin/orders">Về danh sách</Link>
        </Button>
      </div>
    </div>
  );
}
