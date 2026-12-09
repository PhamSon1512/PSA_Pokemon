import type { Route } from './+types/new';
import type { ManualOrderErrors, ManualOrderInput } from '~/lib/order-status';
import { data, Link, redirect } from 'react-router';
import { ChevronLeft } from 'lucide-react';
import { getDb } from '~/.server/db';
import { requireAdminSession } from '~/.server/guard';
import { recordAuditLog } from '~/.server/services/audit-log.service';
import { adminCreateOrder, searchCustomersForOrder, searchProductsForOrder } from '~/.server/services/order.service';
import { ManualOrderForm } from '~/components/admin/orders/ManualOrderForm';
import { Button } from '~/components/ui/button';
import { validateManualOrder } from '~/lib/order-status';

/** Also serves the pickers: ?intent=customers&q=… / ?intent=products&q=… */
export async function loader({ request, context }: Route.LoaderArgs) {
  const { headers } = await requireAdminSession(request, context);
  const url = new URL(request.url);
  const intent = url.searchParams.get('intent');
  const q = url.searchParams.get('q') ?? '';
  const db = getDb(context);
  const init = headers ? { headers } : undefined;
  if (intent === 'customers') return data({ customers: await searchCustomersForOrder(db, q), products: null }, init);
  if (intent === 'products') return data({ customers: null, products: await searchProductsForOrder(db, q) }, init);
  return data({ customers: null, products: null }, init);
}

export type CreateOrderResult =
  | { ok: false; message: string; errors?: ManualOrderErrors }
  | { ok: true; message: string; id: string };

export async function action({ request, context }: Route.ActionArgs) {
  const { user } = await requireAdminSession(request, context);
  let input: ManualOrderInput;
  try {
    input = (await request.json()) as ManualOrderInput;
  } catch {
    return data<CreateOrderResult>({ ok: false, message: 'Dữ liệu gửi lên không hợp lệ' }, { status: 400 });
  }
  const errors = validateManualOrder(input);
  if (Object.keys(errors).length)
    return data<CreateOrderResult>({ ok: false, message: 'Vui lòng sửa các ô báo lỗi', errors }, { status: 400 });

  const db = getDb(context);
  try {
    const r = await adminCreateOrder(db, input, user.id);
    await recordAuditLog(db as any, {
      actorId: user.id,
      actorEmail: user.email,
      action: 'ORDER_CREATED_BY_ADMIN',
      resource: 'orders',
      resourceId: r.id,
      summary: `Tạo đơn #${r.orderNumber} cho ${input.name.trim()} (${r.total.toLocaleString('vi-VN')} ₫)`,
      metadata: {
        customerId: input.customerId ?? null,
        lines: input.lines.map((l) => ({
          productId: l.productId,
          variantId: l.variantId ?? null,
          quantity: l.quantity,
          unitPrice: l.unitPrice,
        })),
        paymentMethod: input.paymentMethod,
        paymentStatus: input.paymentStatus,
        status: input.status,
      },
      ip: request.headers.get('cf-connecting-ip'),
    });
    if (new URL(request.url).searchParams.get('redirect') === '1') throw redirect(`/admin/orders/${r.id}`);
    return data<CreateOrderResult>({ ok: true, message: `Đã tạo đơn #${r.orderNumber}`, id: r.id });
  } catch (err: any) {
    if (err instanceof Response) throw err;
    const status = Number(err?.statusCode) || 500;
    return data<CreateOrderResult>(
      { ok: false, message: status < 500 ? err.message : 'Không tạo được đơn, vui lòng thử lại' },
      { status },
    );
  }
}

export const meta: Route.MetaFunction = () => [{ title: 'Tạo đơn hàng — VCA TCG Admin' }];

export default function AdminOrderNewPage() {
  return (
    <div className="space-y-5 pb-10">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="ghost" size="sm" asChild className="rounded-xl">
          <Link to="/admin/orders">
            <ChevronLeft className="mr-1 h-4 w-4" /> Danh sách đơn hàng
          </Link>
        </Button>
        <h1 className="text-text-main text-xl font-black">Tạo đơn hàng</h1>
      </div>
      <ManualOrderForm />
    </div>
  );
}
