import type { Route } from './+types/checkout';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useForm } from '@mantine/form';
import { Banknote, CheckCircle2, CreditCard, Lock, QrCode, ShieldCheck, ShoppingBag, Truck } from 'lucide-react';
import { toast } from 'sonner';
import { useSnapshot } from 'valtio';
import { requireFeature } from '~/.server/features';
import { requireAuthSession } from '~/.server/guard';
import { Button } from '~/components/ui/button';
import { Input } from '~/components/ui/input';
import { Label } from '~/components/ui/label';
import { Textarea } from '~/components/ui/textarea';
import { apiErrorMessage, http } from '~/lib/http';
import { clearCart, store } from '~/lib/store';

export async function loader({ request, context }: Route.LoaderArgs) {
  await requireFeature(context, 'shop');
  const { user, headers } = await requireAuthSession(request, context);
  return Response.json({ user }, headers ? { headers } : undefined);
}

export const meta: Route.MetaFunction = () => [{ title: 'Thanh toán đơn hàng — VCA TCG' }];

export default function CheckoutPage({ loaderData }: Route.ComponentProps) {
  const { user } = (loaderData as { user: { name?: string; email?: string; phone?: string } }) || {};
  const snap = useSnapshot(store);
  const navigate = useNavigate();
  const [submitting, setSubmitting] = useState(false);

  const form = useForm({
    initialValues: {
      name: user?.name || snap.user?.name || '',
      phone: user?.phone || '',
      email: user?.email || snap.user?.email || '',
      address: '',
      province: '',
      district: '',
      ward: '',
      note: '',
      paymentMethod: 'bank_transfer' as 'cod' | 'bank_transfer',
    },
    validate: {
      name: (v) => (v.trim().length < 2 ? 'Vui lòng nhập họ tên người nhận' : null),
      phone: (v) => (/^(0|\+84)\d{8,10}$/.test(v.trim()) ? null : 'Số điện thoại không hợp lệ (vd: 0912345678)'),
      address: (v) => (v.trim().length < 5 ? 'Vui lòng nhập địa chỉ giao hàng chi tiết' : null),
    },
  });

  const totalAmount = snap.cart.reduce((total, item) => total + item.product.price * item.quantity, 0);

  const handleSubmit = form.onSubmit(async (values) => {
    if (snap.cart.length === 0) {
      toast.error('Giỏ hàng của bạn đang trống');
      return;
    }

    setSubmitting(true);
    try {
      const res = await http.post<{ id: string }>('/api/orders', {
        items: snap.cart.map((item) => ({
          productId: item.product.id,
          variantId: item.variantId,
          quantity: item.quantity,
        })),
        paymentMethod: values.paymentMethod,
        shipping: {
          name: values.name.trim(),
          phone: values.phone.trim(),
          email: values.email.trim() || undefined,
          address: values.address.trim(),
          province: values.province.trim() || undefined,
          district: values.district.trim() || undefined,
          ward: values.ward.trim() || undefined,
        },
        note: values.note.trim() || undefined,
      });

      if (res.data?.id) {
        clearCart();
        toast.success('Đặt hàng thành công!');
        navigate(`/orders/${res.data.id}`);
      }
    } catch (err: any) {
      toast.error(apiErrorMessage(err, 'Không thể tạo đơn hàng, vui lòng thử lại'));
    } finally {
      setSubmitting(false);
    }
  });

  if (snap.cart.length === 0) {
    return (
      <div className="bg-bg-color flex min-h-[70vh] items-center justify-center p-4 dark:bg-[#0b0e12]">
        <div className="border-line w-full max-w-md rounded-3xl border bg-white p-8 text-center shadow-sm dark:border-white/10 dark:bg-[#171c22]">
          <ShoppingBag className="text-muted-foreground mx-auto mb-4 h-12 w-12 opacity-60" />
          <h1 className="text-xl font-bold dark:text-white">Giỏ hàng đang trống</h1>
          <p className="text-muted-foreground mt-2 text-sm">Hãy chọn sản phẩm từ cửa hàng trước khi thanh toán.</p>
          <Button asChild className="bg-brand hover:bg-brand-dark mt-6 rounded-xl font-bold text-white">
            <Link to="/products">Khám phá Cửa hàng</Link>
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-bg-color min-h-screen py-10 dark:bg-[#0b0e12]">
      <div className="container max-w-5xl">
        <div className="mb-8">
          <h1 className="text-3xl font-black tracking-tight dark:text-white">Thanh toán đơn hàng</h1>
          <p className="text-muted-foreground mt-1 text-sm">
            Giá và tồn kho được kiểm tra lại ngay lúc bạn đặt, không lo chênh lệch.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-8 lg:grid-cols-12">
          {/* Shipping & Payment Form */}
          <div className="space-y-6 lg:col-span-7">
            <div className="border-line rounded-3xl border bg-white p-6 shadow-xs dark:border-white/10 dark:bg-[#171c22]">
              <h2 className="mb-4 flex items-center gap-2 text-lg font-bold dark:text-white">
                <Truck className="text-brand h-5 w-5" /> Thông tin nhận hàng
              </h2>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <Label htmlFor="name">Họ và tên *</Label>
                  <Input id="name" placeholder="Nguyễn Văn A" className="mt-1.5 rounded-xl" {...form.getInputProps('name')} />
                  {form.errors.name && <p className="text-destructive mt-1 text-xs">{form.errors.name}</p>}
                </div>
                <div>
                  <Label htmlFor="phone">Số điện thoại *</Label>
                  <Input id="phone" placeholder="0912345678" className="mt-1.5 rounded-xl" {...form.getInputProps('phone')} />
                  {form.errors.phone && <p className="text-destructive mt-1 text-xs">{form.errors.phone}</p>}
                </div>
              </div>

              <div className="mt-4">
                <Label htmlFor="email">Email nhận thông báo</Label>
                <Input
                  id="email"
                  type="email"
                  placeholder="email@example.com"
                  className="mt-1.5 rounded-xl"
                  {...form.getInputProps('email')}
                />
              </div>

              <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <Label htmlFor="province">Tỉnh / Thành phố</Label>
                  <Input
                    id="province"
                    placeholder="TP. Hồ Chí Minh / Hà Nội"
                    className="mt-1.5 rounded-xl"
                    {...form.getInputProps('province')}
                  />
                </div>
                <div>
                  <Label htmlFor="ward">Phường / Xã</Label>
                  <Input id="ward" placeholder="Phường Bến Nghé" className="mt-1.5 rounded-xl" {...form.getInputProps('ward')} />
                </div>
              </div>

              <div className="mt-4">
                <Label htmlFor="address">Địa chỉ chi tiết *</Label>
                <Input
                  id="address"
                  placeholder="Số nhà, tên đường..."
                  className="mt-1.5 rounded-xl"
                  {...form.getInputProps('address')}
                />
                {form.errors.address && <p className="text-destructive mt-1 text-xs">{form.errors.address}</p>}
              </div>

              <div className="mt-4">
                <Label htmlFor="note">Ghi chú cho đơn hàng</Label>
                <Textarea
                  id="note"
                  rows={2}
                  placeholder="Yêu cầu đóng gói chống sốc, thời gian giao hàng..."
                  className="mt-1.5 rounded-xl"
                  {...form.getInputProps('note')}
                />
              </div>
            </div>

            <div className="border-line rounded-3xl border bg-white p-6 shadow-xs dark:border-white/10 dark:bg-[#171c22]">
              <h2 className="mb-4 flex items-center gap-2 text-lg font-bold dark:text-white">
                <CreditCard className="text-brand h-5 w-5" /> Phương thức thanh toán
              </h2>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => form.setFieldValue('paymentMethod', 'bank_transfer')}
                  className={`flex cursor-pointer items-start gap-3 rounded-2xl border p-4 text-left transition-all ${
                    form.values.paymentMethod === 'bank_transfer'
                      ? 'border-brand bg-brand-soft ring-brand/20 dark:bg-brand-dark/20 ring-2'
                      : 'border-line hover:border-brand/50 dark:border-white/10'
                  }`}
                >
                  <QrCode className="text-brand mt-0.5 h-5 w-5 shrink-0" />
                  <div>
                    <div className="text-sm font-bold dark:text-white">Chuyển khoản VietQR</div>
                    <div className="text-muted-foreground mt-0.5 text-xs">Quét mã QR, đối soát tự động</div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => form.setFieldValue('paymentMethod', 'cod')}
                  className={`flex cursor-pointer items-start gap-3 rounded-2xl border p-4 text-left transition-all ${
                    form.values.paymentMethod === 'cod'
                      ? 'border-brand bg-brand-soft ring-brand/20 dark:bg-brand-dark/20 ring-2'
                      : 'border-line hover:border-brand/50 dark:border-white/10'
                  }`}
                >
                  <Banknote className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
                  <div>
                    <div className="text-sm font-bold dark:text-white">Thanh toán khi nhận (COD)</div>
                    <div className="text-muted-foreground mt-0.5 text-xs">Kiểm tra hàng trước khi trả tiền</div>
                  </div>
                </button>
              </div>
            </div>
          </div>

          {/* Order Summary */}
          <div className="lg:col-span-5">
            <div className="border-line sticky top-24 rounded-3xl border bg-white p-6 shadow-xs dark:border-white/10 dark:bg-[#171c22]">
              <h2 className="mb-4 text-lg font-bold dark:text-white">Tóm tắt đơn hàng ({snap.cart.length})</h2>
              <div className="max-h-72 space-y-3 overflow-y-auto pr-1">
                {snap.cart.map((item) => (
                  <div
                    key={`${item.product.id}-${item.variantId || ''}`}
                    className="flex items-center justify-between gap-3 border-b pb-3 dark:border-white/10"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <img
                        src={item.product.image || '/logo.svg'}
                        alt={item.product.name}
                        className="h-12 w-12 shrink-0 rounded-xl border bg-gray-50 object-contain p-1 dark:border-white/10"
                      />
                      <div className="min-w-0">
                        <div className="truncate text-sm font-bold dark:text-white">{item.product.name}</div>
                        {item.variantName && <div className="text-muted-foreground text-xs">{item.variantName}</div>}
                        <div className="text-muted-foreground text-xs">SL: {item.quantity}</div>
                      </div>
                    </div>
                    <div className="shrink-0 text-sm font-bold dark:text-white">
                      {(item.product.price * item.quantity).toLocaleString('vi-VN')} ₫
                    </div>
                  </div>
                ))}
              </div>

              <div className="mt-4 space-y-2 border-t pt-4 text-sm dark:border-white/10">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Tạm tính</span>
                  <span className="font-semibold dark:text-white">{totalAmount.toLocaleString('vi-VN')} ₫</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Phí vận chuyển</span>
                  <span className="font-semibold text-emerald-600">Miễn phí</span>
                </div>
                <div className="flex justify-between border-t pt-3 text-base font-black dark:border-white/10 dark:text-white">
                  <span>Tổng thanh toán</span>
                  <span className="text-brand-dark dark:text-brand-light text-xl">{totalAmount.toLocaleString('vi-VN')} ₫</span>
                </div>
              </div>

              <Button
                type="submit"
                size="lg"
                disabled={submitting}
                className="bg-brand hover:bg-brand-dark mt-6 h-12 w-full cursor-pointer rounded-xl font-black text-white shadow-md"
              >
                <Lock className="mr-2 h-4 w-4" />
                {submitting ? 'Đang xử lý đơn hàng...' : 'Xác nhận đặt hàng'}
              </Button>

              <div className="text-muted-foreground mt-3 flex items-center justify-center gap-1.5 text-xs">
                <ShieldCheck className="h-4 w-4 text-emerald-600" /> Giao dịch được bảo vệ bởi VCA TCG
              </div>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
