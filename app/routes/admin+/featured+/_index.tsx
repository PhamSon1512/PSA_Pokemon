import type { Route } from './+types/_index';
import type { FeaturedItem } from '~/models';
import { useState } from 'react';
import { useRevalidator } from 'react-router';
import { useForm } from '@mantine/form';
import { Layers, Loader2, Plus, Sparkles, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { getDb } from '~/.server/db';
import { requireAdminSession } from '~/.server/guard';
import { listFeaturedItems } from '~/.server/services/featured-item.service';
import { Badge } from '~/components/ui/badge';
import { Button } from '~/components/ui/button';
import { Card, CardContent } from '~/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '~/components/ui/dialog';
import { Input } from '~/components/ui/input';
import { Label } from '~/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '~/components/ui/select';
import { getApiError, http } from '~/lib/http';

export const meta = (_: Route.MetaArgs) => [
  { title: 'Quản lý Mục nổi bật — Quản trị VCA TCG' },
  { name: 'description', content: 'Cấu hình sản phẩm và thẻ bài nổi bật trên trang chủ' },
];

export async function loader({ request, context }: Route.LoaderArgs) {
  await requireAdminSession(request, context);
  const db = getDb(context);
  const items = await listFeaturedItems(db, 'homepage');
  return { items };
}

interface FeaturedFormValues {
  type: 'product' | 'card';
  refId: string;
  section: string;
  sortOrder: number;
}

export default function AdminFeaturedItemsPage({ loaderData }: Route.ComponentProps) {
  const { items } = loaderData as { items: (FeaturedItem & { item: any })[] };
  const { revalidate } = useRevalidator();

  const [createOpen, setCreateOpen] = useState(false);
  const [deletingItem, setDeletingItem] = useState<FeaturedItem | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const createForm = useForm<FeaturedFormValues>({
    initialValues: {
      type: 'product',
      refId: '',
      section: 'homepage',
      sortOrder: 0,
    },
    validate: {
      refId: (v) => (!v.trim() ? 'ID tham chiếu không được để trống' : null),
      section: (v) => (!v.trim() ? 'Section không được để trống' : null),
    },
  });

  const handleCreate = createForm.onSubmit(async (values) => {
    setIsSubmitting(true);
    try {
      await http.post('/api/admin/featured-items', {
        ...values,
        sortOrder: Number(values.sortOrder),
      });
      toast.success('Thêm mục nổi bật thành công');
      setCreateOpen(false);
      createForm.reset();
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
      await http.delete(`/api/admin/featured-items/${deletingItem.id}`);
      toast.success('Xóa mục nổi bật thành công');
      setDeletingItem(null);
      revalidate();
    } catch (err) {
      toast.error(getApiError(err));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="flex flex-col gap-6 p-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-foreground text-2xl font-bold tracking-tight">Mục nổi bật (Featured Items)</h1>
          <p className="text-muted-foreground mt-1 text-sm">Cấu hình các sản phẩm hoặc thẻ bài tiêu biểu hiển thị trên Trang chủ</p>
        </div>
        <Button size="sm" onClick={() => setCreateOpen(true)}>
          <Plus className="mr-2 size-4" />
          Thêm mục nổi bật
        </Button>
      </div>

      {items.length === 0 ? (
        <Card>
          <CardContent className="text-muted-foreground flex flex-col items-center justify-center py-12 text-center">
            <Layers className="text-muted-foreground/50 mb-3 size-12 stroke-1" />
            <p className="text-base font-medium">Chưa có mục nổi bật nào</p>
            <p className="text-sm">Hãy thêm sản phẩm hoặc thẻ bài để ghim lên trang chủ.</p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((row) => {
            const displayTitle = row.item?.name || row.item?.cardName || `ID: ${row.refId}`;
            const displayImage = row.item?.images?.[0] || row.item?.frontImage || row.item?.image;

            return (
              <Card key={row.id} className="relative flex flex-col justify-between overflow-hidden">
                {displayImage && (
                  <div className="bg-muted/40 relative h-44 w-full overflow-hidden">
                    <img src={displayImage} alt={displayTitle} className="h-full w-full object-cover" />
                    <Badge className="absolute top-2 left-2 shadow-xs" variant="secondary">
                      {row.type === 'product' ? 'Sản phẩm' : 'Thẻ kiểm định'}
                    </Badge>
                  </div>
                )}
                <CardContent className="flex flex-1 flex-col gap-2 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <span className="bg-muted text-muted-foreground rounded px-2 py-0.5 font-mono text-xs">{row.section}</span>
                    <span className="text-muted-foreground text-xs">Thứ tự: {row.sortOrder}</span>
                  </div>

                  <div className="line-clamp-2 text-base font-semibold">{displayTitle}</div>
                  <div className="text-muted-foreground font-mono text-xs">Ref ID: {row.refId}</div>

                  <div className="text-muted-foreground mt-auto flex items-center justify-between border-t pt-3 text-xs">
                    <span>{new Date(row.createdAt).toLocaleDateString('vi-VN')}</span>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="text-destructive hover:text-destructive size-8"
                      onClick={() => setDeletingItem(row)}
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* CREATE DIALOG */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Thêm mục nổi bật mới</DialogTitle>
            <DialogDescription>Ghim sản phẩm hoặc thẻ kiểm định lên trang chủ</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreate} className="space-y-4">
            <div className="grid gap-3">
              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1.5">
                  <Label>Loại mục (Type)</Label>
                  <Select
                    value={createForm.values.type}
                    onValueChange={(v) => createForm.setFieldValue('type', v as 'product' | 'card')}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="product">Sản phẩm (product)</SelectItem>
                      <SelectItem value="card">Thẻ bài (card)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="create-section">Khu vực (Section)</Label>
                  <Input id="create-section" placeholder="homepage" {...createForm.getInputProps('section')} />
                  {createForm.errors.section && <p className="text-destructive text-xs">{createForm.errors.section}</p>}
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="create-refId">ID Sản phẩm / ID Thẻ (refId) *</Label>
                <Input id="create-refId" placeholder="Nhập ID tham chiếu..." {...createForm.getInputProps('refId')} />
                {createForm.errors.refId && <p className="text-destructive text-xs">{createForm.errors.refId}</p>}
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="create-sortOrder">Thứ tự hiển thị (sortOrder)</Label>
                <Input id="create-sortOrder" type="number" {...createForm.getInputProps('sortOrder')} />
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

      {/* DELETE CONFIRM DIALOG */}
      <Dialog open={Boolean(deletingItem)} onOpenChange={(open) => !open && setDeletingItem(null)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Xác nhận gỡ mục nổi bật</DialogTitle>
            <DialogDescription>Bạn có chắc chắn muốn gỡ mục nổi bật này khỏi trang chủ?</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeletingItem(null)} disabled={isSubmitting}>
              Hủy
            </Button>
            <Button variant="destructive" onClick={handleDelete} disabled={isSubmitting}>
              {isSubmitting && <Loader2 className="mr-2 size-4 animate-spin" />}
              Xác nhận gỡ
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
