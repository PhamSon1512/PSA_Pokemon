import { useState } from 'react';
import { useNavigate } from 'react-router';
import { useForm } from '@mantine/form';
import { Plus, ShieldCheck, Sparkles, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { useSnapshot } from 'valtio';
import { requireFeature } from '~/.server/features';
import { Button } from '~/components/ui/button';
import { Input } from '~/components/ui/input';
import { Label } from '~/components/ui/label';
import { Textarea } from '~/components/ui/textarea';
import { apiErrorMessage, http } from '~/lib/http';
import { store } from '~/lib/store';

export async function loader({ context }: { context: import('react-router').AppLoadContext }) {
  await requireFeature(context, 'grading');
  return null;
}

export const meta = () => [
  { title: 'Gửi Thẻ Thẩm Định — VCA TCG' },
  { name: 'description', content: 'Đăng ký dịch vụ kiểm định thẻ Pokémon chuyên nghiệp và cấp chứng nhận độc bản.' },
];

export default function GradingSubmissionPage() {
  const snap = useSnapshot(store);
  const navigate = useNavigate();
  const [submitting, setSubmitting] = useState(false);

  const form = useForm({
    initialValues: {
      contactName: snap.user?.name || '',
      contactPhone: '',
      contactEmail: snap.user?.email || '',
      shippingAddress: '',
      customerNote: '',
      items: [{ cardName: '', setName: '', cardNumber: '', language: 'Japanese', conditionNotes: '' }],
    },
    validate: {
      contactName: (v) => (v.trim().length < 2 ? 'Vui lòng nhập họ tên' : null),
      contactPhone: (v) => (v.trim().length < 8 ? 'Vui lòng nhập số điện thoại hợp lệ' : null),
      shippingAddress: (v) => (v.trim().length < 5 ? 'Vui lòng nhập địa chỉ nhận lại thẻ' : null),
    },
  });

  const handleSubmit = form.onSubmit(async (values) => {
    if (!snap.user) {
      toast.error('Vui lòng đăng nhập để gửi hồ sơ thẩm định');
      navigate('/login');
      return;
    }

    const validItems = values.items.filter((i) => i.cardName.trim() && i.setName.trim());
    if (validItems.length === 0) {
      toast.error('Vui lòng nhập ít nhất 1 thẻ (tên thẻ và tên set)');
      return;
    }

    setSubmitting(true);
    try {
      const res = await http.post<{ id: string }>('/api/grading/submissions', {
        contactName: values.contactName.trim(),
        contactPhone: values.contactPhone.trim(),
        contactEmail: values.contactEmail.trim() || undefined,
        shippingAddress: values.shippingAddress.trim(),
        customerNote: values.customerNote.trim() || undefined,
        items: validItems,
      });
      toast.success('Đã gửi hồ sơ thẩm định thành công!');
      navigate(`/account/grading/${res.data.id}`);
    } catch (err: any) {
      toast.error(apiErrorMessage(err, 'Không thể gửi hồ sơ thẩm định'));
    } finally {
      setSubmitting(false);
    }
  });

  return (
    <div className="bg-bg-color min-h-screen py-12 dark:bg-[#0b0e12]">
      <div className="container max-w-4xl">
        <div className="mb-8 text-center">
          <span className="bg-brand-soft text-brand-dark inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-extrabold uppercase">
            <ShieldCheck className="h-4 w-4" /> VCA TCG Grading Service
          </span>
          <h1 className="mt-3 text-3xl font-black tracking-tight dark:text-white">Gửi thẻ thẩm định chuyên nghiệp</h1>
          <p className="text-muted-foreground mt-2 text-sm">
            Chấm điểm theo 4 tiêu chí Centering, Corners, Edges, Surface. Thẻ được đóng slab chống UV và cấp mã chứng nhận để tra
            cứu bất cứ lúc nào.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-6">
          <div className="border-line rounded-3xl border bg-white p-6 shadow-xs dark:border-white/10 dark:bg-[#171c22]">
            <h2 className="mb-4 text-lg font-bold dark:text-white">1. Liên hệ &amp; địa chỉ nhận lại thẻ</h2>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <Label htmlFor="contactName">Họ và tên *</Label>
                <Input
                  id="contactName"
                  placeholder="Nguyễn Văn A"
                  className="mt-1.5 rounded-xl"
                  {...form.getInputProps('contactName')}
                />
                {form.errors.contactName && <p className="text-destructive mt-1 text-xs">{form.errors.contactName}</p>}
              </div>
              <div>
                <Label htmlFor="contactPhone">Số điện thoại *</Label>
                <Input
                  id="contactPhone"
                  placeholder="0912345678"
                  className="mt-1.5 rounded-xl"
                  {...form.getInputProps('contactPhone')}
                />
                {form.errors.contactPhone && <p className="text-destructive mt-1 text-xs">{form.errors.contactPhone}</p>}
              </div>
            </div>
            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <Label htmlFor="contactEmail">Email</Label>
                <Input id="contactEmail" type="email" className="mt-1.5 rounded-xl" {...form.getInputProps('contactEmail')} />
              </div>
              <div>
                <Label htmlFor="shippingAddress">Địa chỉ nhận lại thẻ *</Label>
                <Input
                  id="shippingAddress"
                  placeholder="Số nhà, đường, quận, tỉnh/TP"
                  className="mt-1.5 rounded-xl"
                  {...form.getInputProps('shippingAddress')}
                />
                {form.errors.shippingAddress && <p className="text-destructive mt-1 text-xs">{form.errors.shippingAddress}</p>}
              </div>
            </div>
          </div>

          <div className="border-line rounded-3xl border bg-white p-6 shadow-xs dark:border-white/10 dark:bg-[#171c22]">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-bold dark:text-white">2. Danh sách thẻ gửi thẩm định</h2>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  form.insertListItem('items', {
                    cardName: '',
                    setName: '',
                    cardNumber: '',
                    language: 'Japanese',
                    conditionNotes: '',
                  })
                }
                className="rounded-xl font-bold"
              >
                <Plus className="mr-1.5 h-4 w-4" /> Thêm thẻ
              </Button>
            </div>

            <div className="space-y-4">
              {form.values.items.map((_, index) => (
                <div key={index} className="rounded-2xl border p-4 dark:border-white/10">
                  <div className="mb-3 flex items-center justify-between">
                    <span className="text-muted-foreground text-xs font-extrabold uppercase">Thẻ #{index + 1}</span>
                    {form.values.items.length > 1 && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={() => form.removeListItem('items', index)}
                        className="h-7 w-7 text-red-500"
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    )}
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <Input
                      placeholder="Tên thẻ (vd: Charizard ex) *"
                      className="rounded-xl"
                      {...form.getInputProps(`items.${index}.cardName`)}
                    />
                    <Input
                      placeholder="Bộ / Set (vd: Pokémon 151) *"
                      className="rounded-xl"
                      {...form.getInputProps(`items.${index}.setName`)}
                    />
                    <Input
                      placeholder="Mã số thẻ (vd: 201/165)"
                      className="rounded-xl"
                      {...form.getInputProps(`items.${index}.cardNumber`)}
                    />
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-4">
              <Label htmlFor="customerNote">Ghi chú thêm</Label>
              <Textarea
                id="customerNote"
                rows={2}
                placeholder="Yêu cầu đặc biệt về bảo quản hoặc thời gian..."
                className="mt-1.5 rounded-xl"
                {...form.getInputProps('customerNote')}
              />
            </div>
          </div>

          <Button
            type="submit"
            size="lg"
            disabled={submitting}
            className="bg-brand hover:bg-brand-dark h-12 w-full cursor-pointer rounded-2xl font-black text-white shadow-md"
          >
            <Sparkles className="mr-2 h-4 w-4" />
            {submitting ? 'Đang gửi hồ sơ...' : 'Gửi hồ sơ thẩm định'}
          </Button>
        </form>
      </div>
    </div>
  );
}
