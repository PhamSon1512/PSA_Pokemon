import type { Route } from './+types/orders';
import { Link } from 'react-router';
import { Package } from 'lucide-react';
import { getDb } from '~/.server/db';
import { requireAuthSession } from '~/.server/guard';
import { listUserOrders } from '~/.server/services/order.service';
import { Button } from '~/components/ui/button';
import { ListPager, ListSearch, useListControls } from '~/components/ui/list-controls';
import { StatusBadge } from '~/components/ui/status-badge';

export async function loader({ request, context }: Route.LoaderArgs) {
  const { user, headers } = await requireAuthSession(request, context);
  const db = getDb(context);
  const myOrders = await listUserOrders(db, user.id);
  return Response.json({ orders: myOrders }, headers ? { headers } : undefined);
}

export default function AccountOrdersPage({ loaderData }: Route.ComponentProps) {
  const { orders } = loaderData as unknown as { orders: any[] };
  const list = useListControls(orders, (o) => [
    o.orderNumber,
    o.status,
    o.paymentStatus,
    o.total,
    new Date(o.createdAt).toLocaleDateString('vi-VN'),
  ]);

  return (
    <div className="space-y-4">
      <h2 className="text-vca-950 text-xl font-bold dark:text-white">Đơn hàng của tôi</h2>
      {orders.length === 0 ? (
        <div className="border-line flex flex-col items-center justify-center rounded-2xl border border-dashed bg-white p-12 text-center dark:border-white/10 dark:bg-[#171c22]">
          <Package className="text-muted-foreground mb-3 h-10 w-10 opacity-50" />
          <p className="text-muted-foreground text-sm">Bạn chưa có đơn hàng nào.</p>
          <Button asChild className="bg-brand hover:bg-brand-dark mt-4 rounded-xl font-bold text-white">
            <Link to="/products">Mua sắm ngay</Link>
          </Button>
        </div>
      ) : (
        <div className="space-y-3">
          <ListSearch value={list.query} onChange={list.setQuery} placeholder="Tìm mã đơn, trạng thái, ngày" />
          {list.filtered.length === 0 && (
            <p className="rounded-2xl bg-[#f7f8fb] p-8 text-center text-[13px] text-[#7a8196] dark:bg-white/[0.03]">
              Không có đơn khớp &ldquo;{list.query}&rdquo;
            </p>
          )}
          {list.pageItems.map((order) => (
            <Link
              key={order.id}
              to={`/orders/${order.id}`}
              className="border-line hover:border-brand/40 flex flex-wrap items-center justify-between gap-4 rounded-2xl border bg-white p-5 shadow-xs transition-all dark:border-white/10 dark:bg-[#171c22]"
            >
              <div>
                <div className="text-base font-black dark:text-white">#{order.orderNumber}</div>
                <div className="text-muted-foreground text-xs">{new Date(order.createdAt).toLocaleString('vi-VN')}</div>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <StatusBadge status={order.status} />
                <StatusBadge status={order.paymentStatus} />
                <span className="text-brand-dark dark:text-brand-light text-base font-black">
                  {order.total.toLocaleString('vi-VN')} ₫
                </span>
              </div>
            </Link>
          ))}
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
    </div>
  );
}
