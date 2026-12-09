import type { Route } from './+types/_index';
import type { Testimonial } from '~/models';
import { useState } from 'react';
import { useRevalidator } from 'react-router';
import { useForm } from '@mantine/form';
import { Edit, Loader2, Plus, Quote, Search, Star, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { getDb } from '~/.server/db';
import { requireAdminSession } from '~/.server/guard';
import { listAdminTestimonials } from '~/.server/services/testimonial.service';
import { Badge } from '~/components/ui/badge';
import { Button } from '~/components/ui/button';
import { Card, CardContent } from '~/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '~/components/ui/dialog';
import { Input } from '~/components/ui/input';
import { Label } from '~/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '~/components/ui/select';
import { Textarea } from '~/components/ui/textarea';
import { getApiError, http } from '~/lib/http';

export const meta = (_: Route.MetaArgs) => [
  { title: 'Quản lý Đánh giá khách hàng — Quản trị VCA TCG' },
  { name: 'description', content: 'Quản lý nhận xét và đánh giá trải nghiệm từ cộng đồng' },
];

export async function loader({ request, context }: Route.LoaderArgs) {
  await requireAdminSession(request, context);
  const db = getDb(context);
  const testimonials = await listAdminTestimonials(db);
  return { testimonials };
}

interface TestimonialFormValues {
  name: string;
  role: string;
  avatarUrl: string;
  rating: number;
  content: string;
  sortOrder: number;
  isVisible: boolean;
}

export default function AdminTestimonialsPage({ loaderData }: Route.ComponentProps) {
  const { testimonials } = loaderData as { testimonials: Testimonial[] };
  const { revalidate } = useRevalidator();

  const [search, setSearch] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<Testimonial | null>(null);
  const [deletingItem, setDeletingItem] = useState<Testimonial | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const createForm = useForm<TestimonialFormValues>({
    initialValues: {
      name: '',
      role: 'Collector',
      avatarUrl: '',
      rating: 5,
      content: '',
      sortOrder: 0,
      isVisible: true,
    },
    validate: {
      name: (v) => (!v.trim() ? 'Tên khách hàng không được để trống' : null),
      content: (v) => (!v.trim() ? 'Nội dung nhận xét không được để trống' : null),
      rating: (v) => (v < 1 || v > 5 ? 'Đánh giá từ 1 đến 5 sao' : null),
    },
  });

  const editForm = useForm<TestimonialFormValues>({
    initialValues: {
      name: '',
      role: '',
      avatarUrl: '',
      rating: 5,
      content: '',
      sortOrder: 0,
      isVisible: true,
    },
    validate: {
      name: (v) => (!v.trim() ? 'Tên khách hàng không được để trống' : null),
      content: (v) => (!v.trim() ? 'Nội dung nhận xét không được để trống' : null),
      rating: (v) => (v < 1 || v > 5 ? 'Đánh giá từ 1 đến 5 sao' : null),
    },
  });

  const handleOpenEdit = (item: Testimonial) => {
    setEditingItem(item);
    editForm.setValues({
      name: item.name,
      role: item.role || '',
      avatarUrl: item.avatarUrl || '',
      rating: item.rating ?? 5,
      content: item.content,
      sortOrder: item.sortOrder ?? 0,
      isVisible: item.isVisible ?? true,
    });
  };

  const handleCreate = createForm.onSubmit(async (values) => {
    setIsSubmitting(true);
    try {
      await http.post('/api/admin/testimonials', {
        ...values,
        rating: Number(values.rating),
        sortOrder: Number(values.sortOrder),
      });
      toast.success('Thêm đánh giá thành công');
      setCreateOpen(false);
      createForm.reset();
      revalidate();
    } catch (err) {
      toast.error(getApiError(err));
    } finally {
      setIsSubmitting(false);
    }
  });

  const handleEdit = editForm.onSubmit(async (values) => {
    if (!editingItem) return;
    setIsSubmitting(true);
    try {
      await http.put(`/api/admin/testimonials/${editingItem.id}`, {
        ...values,
        rating: Number(values.rating),
        sortOrder: Number(values.sortOrder),
      });
      toast.success('Cập nhật đánh giá thành công');
      setEditingItem(null);
      revalidate();
    } catch (err) {
      toast.error(getApiError(err));
    } finally {
      setIsSubmitting(false);
    }
  });

  const handleDelete = async () => {
    if (!deletingItem) return;
    setIsSubmitting(true);
    try {
      await http.delete(`/api/admin/testimonials/${deletingItem.id}`);
      toast.success('Xóa nhận xét thành công');
      setDeletingItem(null);
      revalidate();
    } catch (err) {
      toast.error(getApiError(err));
    } finally {
      setIsSubmitting(false);
    }
  };

  const filteredList = testimonials.filter(
    (t) =>
      t.name.toLowerCase().includes(search.toLowerCase()) ||
      t.content.toLowerCase().includes(search.toLowerCase()) ||
      (t.role && t.role.toLowerCase().includes(search.toLowerCase())),
  );

  return (
    <div className="flex flex-col gap-6 p-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-foreground text-2xl font-bold tracking-tight">Đánh giá khách hàng</h1>
          <p className="text-muted-foreground mt-1 text-sm">Quản lý nhận xét và phản hồi thực tế từ cộng đồng nhà sưu tầm</p>
        </div>
        <Button size="sm" onClick={() => setCreateOpen(true)}>
          <Plus className="mr-2 size-4" />
          Thêm đánh giá
        </Button>
      </div>

      <div className="flex items-center gap-4">
        <div className="relative max-w-sm flex-1">
          <Search className="text-muted-foreground absolute top-1/2 left-3 size-4 -translate-y-1/2" />
          <Input
            placeholder="Tìm theo tên hoặc nội dung..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>
      </div>

      {filteredList.length === 0 ? (
        <Card>
          <CardContent className="text-muted-foreground flex flex-col items-center justify-center py-12 text-center">
            <Quote className="text-muted-foreground/50 mb-3 size-12 stroke-1" />
            <p className="text-base font-medium">Chưa có đánh giá nào</p>
            <p className="text-sm">Hãy thêm đánh giá từ khách hàng để hiển thị trên trang chủ.</p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filteredList.map((item) => (
            <Card key={item.id} className="relative flex flex-col justify-between overflow-hidden">
              <CardContent className="flex flex-col gap-3 p-5">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-3">
                    {item.avatarUrl ? (
                      <img src={item.avatarUrl} alt={item.name} className="size-10 rounded-full border object-cover" />
                    ) : (
                      <div className="bg-primary/10 text-primary flex size-10 items-center justify-center rounded-full font-bold">
                        {item.name.charAt(0).toUpperCase()}
                      </div>
                    )}
                    <div>
                      <div className="text-sm font-semibold">{item.name}</div>
                      <div className="text-muted-foreground text-xs">{item.role || 'Khách hàng'}</div>
                    </div>
                  </div>
                  <Badge variant={item.isVisible ? 'default' : 'secondary'}>{item.isVisible ? 'Hiển thị' : 'Ẩn'}</Badge>
                </div>

                <div className="text-vca-500 flex items-center gap-1">
                  {Array.from({ length: 5 }).map((_, idx) => (
                    <Star
                      key={idx}
                      className={`size-3.5 ${idx < (item.rating ?? 5) ? 'fill-vca-500 text-vca-500' : 'text-muted-foreground/30'}`}
                    />
                  ))}
                </div>

                <p className="text-foreground/80 line-clamp-3 text-sm italic">"{item.content}"</p>

                <div className="text-muted-foreground mt-auto flex items-center justify-between border-t pt-3 text-xs">
                  <span>Thứ tự: {item.sortOrder}</span>
                  <div className="flex items-center gap-1">
                    <Button variant="ghost" size="icon" className="size-8" onClick={() => handleOpenEdit(item)}>
                      <Edit className="size-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="text-destructive hover:text-destructive size-8"
                      onClick={() => setDeletingItem(item)}
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* CREATE DIALOG */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Thêm đánh giá mới</DialogTitle>
            <DialogDescription>Nhập thông tin đánh giá từ người dùng để hiển thị trên website</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreate} className="space-y-4">
            <div className="grid gap-3">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="create-name">Tên khách hàng *</Label>
                <Input id="create-name" {...createForm.getInputProps('name')} />
                {createForm.errors.name && <p className="text-destructive text-xs">{createForm.errors.name}</p>}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="create-role">Danh hiệu / Vai trò</Label>
                  <Input id="create-role" placeholder="Nhà sưu tầm PSA 10" {...createForm.getInputProps('role')} />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="create-rating">Số sao (1 - 5)</Label>
                  <Input id="create-rating" type="number" min="1" max="5" {...createForm.getInputProps('rating')} />
                </div>
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="create-avatarUrl">URL Ảnh đại diện</Label>
                <Input id="create-avatarUrl" placeholder="https://..." {...createForm.getInputProps('avatarUrl')} />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="create-content">Nội dung nhận xét *</Label>
                <Textarea
                  id="create-content"
                  rows={3}
                  placeholder="Dịch vụ thẩm định rất nhanh và chuyên nghiệp..."
                  {...createForm.getInputProps('content')}
                />
                {createForm.errors.content && <p className="text-destructive text-xs">{createForm.errors.content}</p>}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="create-sortOrder">Thứ tự hiển thị</Label>
                  <Input id="create-sortOrder" type="number" {...createForm.getInputProps('sortOrder')} />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label>Trạng thái</Label>
                  <Select
                    value={createForm.values.isVisible ? 'true' : 'false'}
                    onValueChange={(v) => createForm.setFieldValue('isVisible', v === 'true')}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="true">Hiển thị (Trang chủ)</SelectItem>
                      <SelectItem value="false">Ẩn</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
                Hủy
              </Button>
              <Button type="submit" disabled={isSubmitting}>
                {isSubmitting && <Loader2 className="mr-2 size-4 animate-spin" />}
                Lưu
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* EDIT DIALOG */}
      <Dialog open={Boolean(editingItem)} onOpenChange={(open) => !open && setEditingItem(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Chỉnh sửa nhận xét</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleEdit} className="space-y-4">
            <div className="grid gap-3">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="edit-name">Tên khách hàng *</Label>
                <Input id="edit-name" {...editForm.getInputProps('name')} />
                {editForm.errors.name && <p className="text-destructive text-xs">{editForm.errors.name}</p>}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="edit-role">Danh hiệu / Vai trò</Label>
                  <Input id="edit-role" {...editForm.getInputProps('role')} />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="edit-rating">Số sao (1 - 5)</Label>
                  <Input id="edit-rating" type="number" min="1" max="5" {...editForm.getInputProps('rating')} />
                </div>
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="edit-avatarUrl">URL Ảnh đại diện</Label>
                <Input id="edit-avatarUrl" {...editForm.getInputProps('avatarUrl')} />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="edit-content">Nội dung nhận xét *</Label>
                <Textarea id="edit-content" rows={3} {...editForm.getInputProps('content')} />
                {editForm.errors.content && <p className="text-destructive text-xs">{editForm.errors.content}</p>}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="edit-sortOrder">Thứ tự hiển thị</Label>
                  <Input id="edit-sortOrder" type="number" {...editForm.getInputProps('sortOrder')} />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label>Trạng thái</Label>
                  <Select
                    value={editForm.values.isVisible ? 'true' : 'false'}
                    onValueChange={(v) => editForm.setFieldValue('isVisible', v === 'true')}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="true">Hiển thị (Trang chủ)</SelectItem>
                      <SelectItem value="false">Ẩn</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setEditingItem(null)}>
                Hủy
              </Button>
              <Button type="submit" disabled={isSubmitting}>
                {isSubmitting && <Loader2 className="mr-2 size-4 animate-spin" />}
                Cập nhật
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* DELETE CONFIRM DIALOG */}
      <Dialog open={Boolean(deletingItem)} onOpenChange={(open) => !open && setDeletingItem(null)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Xác nhận xóa đánh giá</DialogTitle>
            <DialogDescription>
              Bạn có chắc chắn muốn xóa đánh giá của <strong>{deletingItem?.name}</strong>? Hành động này không thể hoàn tác.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeletingItem(null)} disabled={isSubmitting}>
              Hủy
            </Button>
            <Button variant="destructive" onClick={handleDelete} disabled={isSubmitting}>
              {isSubmitting && <Loader2 className="mr-2 size-4 animate-spin" />}
              Xác nhận xóa
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
