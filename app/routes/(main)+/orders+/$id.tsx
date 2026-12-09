import type { Route } from './+types/$id';
import { useState } from 'react';
import { Link, useRevalidator } from 'react-router';
import { CheckCircle2, ChevronLeft, Clock, Copy, QrCode, Truck, XCircle } from 'lucide-react';
import { toast } from 'sonner';
import { getDb } from '~/.server/db';
import { requireAuthSession } from '~/.server/guard';
import { getOrderDetail } from '~/.server/services/order.service';
import { getDefaultPaymentAccount } from '~/.server/services/payment-account.service';
import { getWalletBalance } from '~/.server/services/wallet.service';
import { buildVietQrUrl } from '~/.server/utils/vietqr';
import { Button } from '~/components/ui/button';
import { ConfirmDialog } from '~/components/ui/confirm-dialog';
import { StatusBadge } from '~/components/ui/status-badge';
import { PayWithWalletButton } from '~/components/wallet/PayWithWalletButton';
import { apiErrorMessage, http } from '~/lib/http';
import { isAdminRole } from '~/lib/roles';

export async function loader({ request, context, params }: Route.LoaderArgs) {
  const { user, headers } = await requireAuthSession(request, context);
  const db = getDb(context);
  const order = await getOrderDetail(db, params.id, user.id, isAdminRole(user.role));
  if (!order) throw new Response('Không tìm thấy đơn hàng', { status: 404 });

  const defaultAccount = order.paymentMethod === 'bank_transfer' ? await getDefaultPaymentAccount(db) : null;
  const qrUrl =
    defaultAccount && order.paymentStatus !== 'PAID'
      ? buildVietQrUrl({
          bankCode: defaultAccount.bankCode,
          accountNo: defaultAccount.accountNo,
          accountName: defaultAccount.accountName,
          amount: order.total,
          addInfo: `VCA ${order.orderNumber}`,
        })
      : null;

  const walletBalance = await getWalletBalance(db as any, user.id).catch(() => 0);

  return Response.json({ order, defaultAccount, qrUrl, walletBalance }, headers ? { headers } : undefined);
}

export const meta: Route.MetaFunction = () => [{ title: 'Chi tiết đơn hàng — VCA TCG' }];

export default function OrderDetailPage({ loaderData }: Route.ComponentProps) {
  const { order, defaultAccount, qrUrl, walletBalance } = loaderData as unknown as {
    walletBalance: number;
    order: any;
    defaultAccount: any;
    qrUrl: string | null;
  };
  const revalidator = useRevalidator();
  const [confirmingPayment, setConfirmingPayment] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);

  const canCustomerCancel = order.status === 'PENDING' && Date.now() - new Date(order.createdAt).getTime() <= 30 * 60 * 1000;

  const handleReportPaid = async () => {
    setConfirmingPayment(true);
    try {
      await http.post(`/api/orders/${order.id}/payment-proof`, {});
      toast.success('Đã gửi thông báo xác nhận chuyển khoản cho Admin');
      revalidator.revalidate();
    } catch (err: any) {
      toast.error(apiErrorMessage(err, 'Không thể cập nhật'));
    } finally {
      setConfirmingPayment(false);
    }
  };

  const handleCancelOrder = async () => {
    try {
      await http.post(`/api/orders/${order.id}/cancel`, { reason: 'Khách hàng tự hủy đơn' });
      toast.success('Đã hủy đơn hàng và hoàn lại tồn kho');
      setCancelOpen(false);
      revalidator.revalidate();
    } catch (err: any) {
      toast.error(apiErrorMessage(err, 'Không thể hủy đơn hàng'));
    }
  };

  return (
    <div className="bg-bg-color min-h-screen py-10 dark:bg-[#0b0e12]">
      <div className="container max-w-4xl">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
          <Button variant="ghost" size="sm" asChild className="rounded-xl">
            <Link to="/account/orders">
              <ChevronLeft className="mr-1 h-4 w-4" /> Đơn hàng của tôi
            </Link>
          </Button>
          {canCustomerCancel && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setCancelOpen(true)}
              className="rounded-xl border-red-200 text-red-600 hover:bg-red-50"
            >
              <XCircle className="mr-1.5 h-4 w-4" /> Hủy đơn hàng
            </Button>
          )}
        </div>

        <div className="border-line mb-6 rounded-3xl border bg-white p-6 shadow-xs dark:border-white/10 dark:bg-[#171c22]">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b pb-5 dark:border-white/10">
            <div>
              <div className="text-muted-foreground text-xs font-bold uppercase">Mã đơn hàng</div>
              <h1 className="text-2xl font-black dark:text-white">#{order.orderNumber}</h1>
              <div className="text-muted-foreground mt-1 text-xs">Đặt lúc {new Date(order.createdAt).toLocaleString('vi-VN')}</div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge status={order.status} />
              <StatusBadge status={order.paymentStatus} />
            </div>
          </div>

          {order.trackingCode && (
            <div className="mt-4 flex items-center gap-2 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-800 dark:border-blue-900/40 dark:bg-blue-900/20 dark:text-blue-200">
              <Truck className="h-4 w-4 shrink-0" />
              <span>
                Mã vận đơn: <strong>{order.trackingCode}</strong>
              </span>
            </div>
          )}

          {order.paymentStatus !== 'PAID' && !['CANCELLED', 'RETURNED'].includes(order.status) && (
            <div className="mt-4">
              <PayWithWalletButton
                kind="order"
                id={order.id}
                amount={order.total}
                balance={walletBalance}
                onPaid={() => revalidator.revalidate()}
              />
            </div>
          )}

          {/* VietQR Payment Block */}
          {order.paymentMethod === 'bank_transfer' && order.paymentStatus !== 'PAID' && (
            <div className="border-vca-200 bg-vca-50/70 dark:border-vca-900/40 dark:bg-vca-950/20 mt-6 grid grid-cols-1 gap-6 rounded-2xl border p-5 md:grid-cols-2">
              <div className="flex flex-col items-center justify-center rounded-xl bg-white p-4 dark:bg-[#11151b]">
                {qrUrl ? (
                  <img src={qrUrl} alt="VietQR thanh toán" className="h-56 w-56 object-contain" />
                ) : (
                  <div className="text-muted-foreground flex flex-col items-center gap-2 py-8 text-center text-xs">
                    <QrCode className="h-10 w-10 opacity-50" />
                    Cửa hàng chưa cấu hình tài khoản ngân hàng mặc định.
                  </div>
                )}
              </div>
              <div className="flex flex-col justify-between gap-4">
                <div className="space-y-2 text-sm">
                  <div className="text-vca-900 dark:text-vca-300 font-black">Thông tin chuyển khoản</div>
                  {defaultAccount && (
                    <>
                      <div>
                        Ngân hàng:{' '}
                        <strong>
                          {defaultAccount.bankName} ({defaultAccount.bankCode})
                        </strong>
                      </div>
                      <div className="flex items-center gap-2">
                        Số TK: <strong>{defaultAccount.accountNo}</strong>
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard?.writeText(defaultAccount.accountNo);
                            toast.success('Đã sao chép số tài khoản');
                          }}
                          className="text-brand hover:underline"
                        >
                          <Copy className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <div>
                        Chủ TK: <strong>{defaultAccount.accountName}</strong>
                      </div>
                    </>
                  )}
                  <div>
                    Số tiền: <strong className="text-brand-dark text-base">{order.total.toLocaleString('vi-VN')} ₫</strong>
                  </div>
                  <div>
                    Nội dung CK: <strong>VCA {order.orderNumber}</strong>
                  </div>
                </div>

                {order.paymentStatus === 'AWAITING_VERIFY' ? (
                  <div className="bg-vca-100 text-vca-900 dark:bg-vca-900/40 dark:text-vca-200 flex items-center gap-2 rounded-xl px-3 py-2.5 text-xs font-bold">
                    <Clock className="h-4 w-4" /> Đã gửi xác nhận — đang chờ Admin đối soát.
                  </div>
                ) : (
                  <Button
                    type="button"
                    disabled={confirmingPayment}
                    onClick={handleReportPaid}
                    className="bg-brand hover:bg-brand-dark cursor-pointer rounded-xl font-bold text-white"
                  >
                    <CheckCircle2 className="mr-2 h-4 w-4" />
                    {confirmingPayment ? 'Đang gửi...' : 'Tôi đã chuyển khoản'}
                  </Button>
                )}
              </div>
            </div>
          )}

          {/* Items */}
          <div className="mt-6">
            <h2 className="text-muted-foreground mb-3 text-sm font-bold uppercase">Sản phẩm đã đặt</h2>
            <div className="divide-y rounded-2xl border dark:divide-white/10 dark:border-white/10">
              {order.items?.map((item: any) => (
                <div key={item.id} className="flex items-center justify-between px-4 py-3 text-sm">
                  <div>
                    <div className="font-bold dark:text-white">{item.productName}</div>
                    {item.variantLabel && <div className="text-muted-foreground text-xs">{item.variantLabel}</div>}
                    <div className="text-muted-foreground text-xs">Số lượng: {item.quantity}</div>
                  </div>
                  <div className="font-bold dark:text-white">{(item.price * item.quantity).toLocaleString('vi-VN')} ₫</div>
                </div>
              ))}
            </div>
          </div>

          <div className="mt-5 flex justify-between border-t pt-4 text-base font-black dark:border-white/10 dark:text-white">
            <span>Tổng thanh toán</span>
            <span className="text-brand-dark dark:text-brand-light text-xl">{order.total.toLocaleString('vi-VN')} ₫</span>
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={cancelOpen}
        onOpenChange={setCancelOpen}
        title="Hủy đơn hàng?"
        description="Bạn có chắc chắn muốn hủy đơn hàng này? Số lượng tồn kho sẽ được hoàn lại tự động."
        confirmLabel="Xác nhận hủy"
        variant="destructive"
        onConfirm={handleCancelOrder}
      />
    </div>
  );
}
