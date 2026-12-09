import type { Route } from './+types/_index';
import { useMemo, useState } from 'react';
import { useRevalidator } from 'react-router';
import { useForm } from '@mantine/form';
import { ChevronLeft, ChevronRight, Edit, FolderOpen, Hash, Plus, RefreshCw, Search, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import xior from 'xior';
import { getDb } from '~/.server/db';
import { requireAdminSession } from '~/.server/guard';
import { listCategoriesWithCount } from '~/.server/services/category.service';
import { RowActions } from '~/components/admin/kit';
import { Badge } from '~/components/ui/badge';
import { Button } from '~/components/ui/button';
import { Card, CardContent } from '~/components/ui/card';
import { ConfirmDialog } from '~/components/ui/confirm-dialog';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '~/components/ui/dialog';
import { Input } from '~/components/ui/input';
import { Label } from '~/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '~/components/ui/select';
import { StatusBadge } from '~/components/ui/status-badge';
import { Textarea } from '~/components/ui/textarea';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '~/components/ui/tooltip';
import { apiErrorMessage } from '~/lib/http';

/* ─────────────────────── Slug helper ─────────────────────── */
function generateSlug(text: string, maxLen = 80): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .slice(0, maxLen)
    .replace(/-$/, '');
}

/* ─────────────────────── Loader ─────────────────────── */
export async function loader({ request, context }: Route.LoaderArgs) {
  await requireAdminSession(request, context);
  const db = getDb(context);
  const categories = await listCategoriesWithCount(db);
  return { categories };
}

type CategoryRow = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  status: 'ACTIVE' | 'INACTIVE';
  createdAt: Date | null;
  productCount: number;
};

interface CategoryFormValues {
  name: string;
  slug: string;
  description: string;
  status: 'ACTIVE' | 'INACTIVE';
}

/* ─────────────────────── Page ─────────────────────── */
const PAGE_SIZE = 10;

export default function AdminCategoriesPage({ loaderData }: Route.ComponentProps) {
  const { categories } = loaderData as { categories: CategoryRow[] };
  const { revalidate } = useRevalidator();

  /* ── Filter & Search ── */
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'ACTIVE' | 'INACTIVE'>('all');

  const filteredCategories = useMemo(() => {
    return categories.filter((cat) => {
      const matchSearch =
        !searchQuery.trim() ||
        cat.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        cat.slug.toLowerCase().includes(searchQuery.toLowerCase());
      const matchStatus = statusFilter === 'all' || cat.status === statusFilter;
      return matchSearch && matchStatus;
    });
  }, [categories, searchQuery, statusFilter]);

  /* ── Pagination ── */
  const [currentPage, setCurrentPage] = useState(1);
  const totalPages = Math.ceil(filteredCategories.length / PAGE_SIZE) || 1;

  const pagedCategories = useMemo(() => {
    const start = (currentPage - 1) * PAGE_SIZE;
    return filteredCategories.slice(start, start + PAGE_SIZE);
  }, [filteredCategories, currentPage]);

  /* ── Create dialog ── */
  const [createOpen, setCreateOpen] = useState(false);
  const createForm = useForm<CategoryFormValues>({
    initialValues: { name: '', slug: '', description: '', status: 'ACTIVE' },
    validate: {
      name: (v) => (!v.trim() ? 'Tên danh mục không được để trống' : null),
      slug: (v) =>
        !v.trim()
          ? 'Đường dẫn không được để trống'
          : !/^[a-z0-9-]+$/.test(v)
            ? 'Slug chỉ gồm chữ thường, số và dấu gạch ngang'
            : null,
    },
  });

  /* ── Edit dialog ── */
  const [editOpen, setEditOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<CategoryRow | null>(null);
  const editForm = useForm<CategoryFormValues>({
    initialValues: { name: '', slug: '', description: '', status: 'ACTIVE' },
    validate: {
      name: (v) => (!v.trim() ? 'Tên danh mục không được để trống' : null),
      slug: (v) =>
        !v.trim()
          ? 'Đường dẫn không được để trống'
          : !/^[a-z0-9-]+$/.test(v)
            ? 'Slug chỉ gồm chữ thường, số và dấu gạch ngang'
            : null,
    },
  });

  /* ── Delete dialog ── */
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<CategoryRow | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const [isSubmitting, setIsSubmitting] = useState(false);

  /* ── Handlers ── */
  const handleCreate = createForm.onSubmit(async (values) => {
    setIsSubmitting(true);
    try {
      const client = xior.create({ baseURL: '/api' });
      await client.post('/admin/categories', values);
      toast.success('Đã thêm danh mục thành công!');
      setCreateOpen(false);
      createForm.reset();
      revalidate();
    } catch {
      toast.error('Có lỗi xảy ra khi thêm danh mục');
    } finally {
      setIsSubmitting(false);
    }
  });

  const openEdit = (cat: CategoryRow) => {
    setEditTarget(cat);
    editForm.setValues({ name: cat.name, slug: cat.slug, description: cat.description ?? '', status: cat.status });
    setEditOpen(true);
  };

  const handleEdit = editForm.onSubmit(async (values) => {
    if (!editTarget) return;
    setIsSubmitting(true);
    try {
      const client = xior.create({ baseURL: '/api' });
      await client.patch(`/admin/categories/${editTarget.id}`, values);
      toast.success('Đã cập nhật danh mục!');
      setEditOpen(false);
      revalidate();
    } catch (err: any) {
      toast.error(apiErrorMessage(err, 'Có lỗi xảy ra khi cập nhật danh mục'));
    } finally {
      setIsSubmitting(false);
    }
  });

  const openDelete = (cat: CategoryRow) => {
    setDeleteTarget(cat);
    setDeleteOpen(true);
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    if (deleteTarget.productCount > 0) {
      toast.error(`Không thể xóa danh mục "${deleteTarget.name}" vì đang có ${deleteTarget.productCount} sản phẩm đang sử dụng`);
      setDeleteOpen(false);
      return;
    }
    setIsDeleting(true);
    try {
      const client = xior.create({ baseURL: '/api' });
      await client.delete(`/admin/categories/${deleteTarget.id}`);
      toast.success('Đã xóa danh mục!');
      setDeleteOpen(false);
      revalidate();
    } catch (err: any) {
      const msg = err?.response?.data?.error || err?.message || 'Lỗi khi xóa danh mục';
      toast.error(msg);
    } finally {
      setIsDeleting(false);
    }
  };

  /* ── Render ── */
  return (
    <TooltipProvider delayDuration={200}>
      <div className="space-y-6 pb-12">
        {/* Header */}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-2xl font-bold tracking-tight text-gray-900 sm:text-3xl dark:text-white">Quản lý Danh mục</h1>
              <span className="border-vca-200 bg-vca-50 text-vca-700 dark:border-vca-900 dark:bg-vca-950 dark:text-vca-400 rounded-md border px-2 py-0.5 text-xs font-semibold">
                {categories.length} danh mục
              </span>
            </div>
            <p className="text-muted-foreground mt-1 text-sm">Thiết lập và quản lý các danh mục sản phẩm.</p>
          </div>

          <div className="flex items-center gap-2">
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => revalidate()}
                  className="hover:border-vca-500 hover:bg-vca-50 hover:text-vca-600 dark:hover:bg-vca-500/10 dark:hover:text-vca-400 h-9 w-9 cursor-pointer rounded-lg border border-gray-200 bg-white text-gray-700 transition-colors dark:border-white/10 dark:bg-white/5 dark:text-gray-300"
                >
                  <RefreshCw className="h-4 w-4" />
                </Button>
              </TooltipTrigger>
              <TooltipContent side="bottom">
                <p>Làm mới dữ liệu</p>
              </TooltipContent>
            </Tooltip>

            <Button
              onClick={() => {
                createForm.reset();
                setCreateOpen(true);
              }}
              className="bg-vca-500 hover:bg-vca-600 h-9 cursor-pointer gap-2 rounded-lg px-4 text-xs font-semibold text-white shadow-xs"
            >
              <Plus className="h-4 w-4" /> Thêm danh mục
            </Button>
          </div>
        </div>

        {/* KPI row */}
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Card className="rounded-xl border-0 shadow-sm dark:bg-[#161b22]">
            <CardContent className="p-4">
              <div className="text-muted-foreground text-xs font-medium">Tổng danh mục</div>
              <div className="mt-1 text-2xl font-bold text-gray-900 dark:text-white">{categories.length}</div>
            </CardContent>
          </Card>
          <Card className="rounded-xl border-0 shadow-sm dark:bg-[#161b22]">
            <CardContent className="p-4">
              <div className="text-muted-foreground text-xs font-medium">Có sản phẩm</div>
              <div className="mt-1 text-2xl font-bold text-emerald-600 dark:text-emerald-400">
                {categories.filter((c) => c.productCount > 0).length}
              </div>
            </CardContent>
          </Card>
          <Card className="rounded-xl border-0 shadow-sm dark:bg-[#161b22]">
            <CardContent className="p-4">
              <div className="text-muted-foreground text-xs font-medium">Chưa có sản phẩm</div>
              <div className="mt-1 text-2xl font-bold text-gray-400">{categories.filter((c) => c.productCount === 0).length}</div>
            </CardContent>
          </Card>
        </div>

        {/* Filters */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-1 items-center gap-2">
            <div className="relative max-w-sm flex-1">
              <Search className="text-muted-foreground absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2" />
              <Input
                placeholder="Tìm danh mục theo tên hoặc slug..."
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setCurrentPage(1);
                }}
                className="h-9 pl-9 text-xs"
              />
            </div>
            <Select
              value={statusFilter}
              onValueChange={(v) => {
                setStatusFilter(v as any);
                setCurrentPage(1);
              }}
            >
              <SelectTrigger className="h-9 w-[150px] text-xs">
                <SelectValue placeholder="Trạng thái" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all" className="text-xs">
                  Tất cả trạng thái
                </SelectItem>
                <SelectItem value="ACTIVE" className="text-xs">
                  Đang hoạt động
                </SelectItem>
                <SelectItem value="INACTIVE" className="text-xs">
                  Đang ẩn
                </SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        {/* Table */}
        <Card className="overflow-hidden rounded-xl border-0 shadow-sm dark:bg-[#161b22]">
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="text-muted-foreground border-y border-gray-200/80 bg-gray-50/80 text-[11px] font-semibold uppercase dark:border-white/10 dark:bg-white/5">
                  <tr>
                    <th className="w-12 px-4 py-3 text-center">STT</th>
                    <th className="px-4 py-3">Tên danh mục</th>
                    <th className="px-4 py-3">Đường dẫn (Slug)</th>
                    <th className="px-4 py-3 text-center">Trạng thái</th>
                    <th className="px-4 py-3">Mô tả</th>
                    <th className="px-4 py-3 text-center">Sản phẩm</th>
                    <th className="w-14 px-4 py-3" aria-label="Thao tác" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 bg-white dark:divide-white/5 dark:bg-transparent">
                  {pagedCategories.map((cat, index) => (
                    <tr
                      key={cat.id}
                      onClick={() => openEdit(cat)}
                      className="group cursor-pointer transition-colors hover:bg-gray-50/80 dark:hover:bg-white/5"
                    >
                      <td className="text-muted-foreground px-4 py-3 text-center font-mono font-medium">
                        {(currentPage - 1) * PAGE_SIZE + index + 1}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <div className="bg-vca-50 dark:bg-vca-500/10 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg">
                            <FolderOpen className="text-vca-500 h-4 w-4" />
                          </div>
                          <span className="font-semibold text-gray-900 dark:text-white">{cat.name}</span>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <span className="inline-flex items-center gap-1 rounded-md bg-gray-100 px-2 py-0.5 font-mono text-[11px] text-gray-600 dark:bg-white/10 dark:text-gray-400">
                          <Hash className="h-2.5 w-2.5" />
                          {cat.slug}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-center">
                        <StatusBadge status={cat.status} />
                      </td>
                      <td className="text-muted-foreground max-w-[200px] truncate px-4 py-3 text-[11px]">
                        {cat.description || <span className="italic opacity-50">Chưa có mô tả</span>}
                      </td>
                      <td className="px-4 py-3 text-center">
                        <Badge
                          className={`text-[11px] font-semibold ${
                            cat.productCount > 0
                              ? 'border-0 bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-400'
                              : 'border border-gray-200 bg-gray-50 text-gray-500 dark:border-white/10 dark:bg-white/5 dark:text-gray-400'
                          }`}
                        >
                          {cat.productCount}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-right" onClick={(e) => e.stopPropagation()}>
                        <RowActions
                          label={`Thao tác với ${cat.name}`}
                          actions={[
                            { label: 'Chỉnh sửa danh mục', icon: <Edit className="h-4 w-4" />, onSelect: () => openEdit(cat) },
                            {
                              label: 'Xoá danh mục',
                              icon: <Trash2 className="h-4 w-4" />,
                              destructive: true,
                              separated: true,
                              onSelect: () => openDelete(cat),
                            },
                          ]}
                        />
                      </td>
                    </tr>
                  ))}

                  {filteredCategories.length === 0 && (
                    <tr>
                      <td colSpan={7} className="text-muted-foreground py-16 text-center">
                        <div className="flex flex-col items-center gap-2">
                          <FolderOpen className="h-8 w-8 opacity-30" />
                          <p>Không tìm thấy danh mục nào.</p>
                        </div>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {/* ── Pagination Footer ── */}
            {totalPages > 1 && (
              <div className="flex items-center justify-between border-t border-gray-200/80 px-4 py-3 dark:border-white/10">
                <div className="text-muted-foreground text-xs">
                  Hiển thị {(currentPage - 1) * PAGE_SIZE + 1} - {Math.min(currentPage * PAGE_SIZE, filteredCategories.length)} /{' '}
                  {filteredCategories.length} danh mục
                </div>
                <div className="flex items-center gap-1">
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-8 w-8 p-0"
                    disabled={currentPage <= 1}
                    onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </Button>
                  {Array.from({ length: totalPages }).map((_, i) => (
                    <Button
                      key={i + 1}
                      variant={currentPage === i + 1 ? 'default' : 'outline'}
                      size="sm"
                      className={`h-8 w-8 p-0 text-xs ${currentPage === i + 1 ? 'bg-vca-500 hover:bg-vca-600 text-white' : ''}`}
                      onClick={() => setCurrentPage(i + 1)}
                    >
                      {i + 1}
                    </Button>
                  ))}
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-8 w-8 p-0"
                    disabled={currentPage >= totalPages}
                    onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  >
                    <ChevronRight className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        {/* ── Create Dialog ── */}
        <Dialog open={createOpen} onOpenChange={setCreateOpen}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Plus className="text-vca-500 h-4 w-4" />
                Thêm danh mục mới
              </DialogTitle>
              <DialogDescription>Nhập thông tin danh mục sản phẩm mới.</DialogDescription>
            </DialogHeader>
            <form onSubmit={handleCreate} className="space-y-4 pt-2">
              <div className="flex flex-col gap-1">
                <Label className="text-xs font-medium text-gray-600 dark:text-gray-400">
                  Tên danh mục <span className="text-red-500">*</span>
                </Label>
                <Input
                  placeholder="Ví dụ: Booster Box, Single Card..."
                  {...createForm.getInputProps('name')}
                  onChange={(e) => {
                    createForm.setFieldValue('name', e.target.value);
                    createForm.setFieldValue('slug', generateSlug(e.target.value));
                  }}
                />
                {createForm.errors.name && <p className="text-[11px] font-medium text-red-500">{createForm.errors.name}</p>}
              </div>

              <div className="flex flex-col gap-1">
                <Label className="text-xs font-medium text-gray-600 dark:text-gray-400">
                  Đường dẫn (Slug) <span className="text-red-500">*</span>
                </Label>
                <Input placeholder="booster-box" {...createForm.getInputProps('slug')} className="font-mono text-xs" />
                {createForm.errors.slug && <p className="text-[11px] font-medium text-red-500">{createForm.errors.slug}</p>}
              </div>

              <div className="flex flex-col gap-1">
                <Label className="text-xs font-medium text-gray-600 dark:text-gray-400">Trạng thái</Label>
                <Select
                  value={createForm.values.status}
                  onValueChange={(v) => createForm.setFieldValue('status', v as 'ACTIVE' | 'INACTIVE')}
                >
                  <SelectTrigger className="text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ACTIVE" className="text-xs">
                      Hiển thị (Hoạt động)
                    </SelectItem>
                    <SelectItem value="INACTIVE" className="text-xs">
                      Ẩn (Không hoạt động)
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="flex flex-col gap-1">
                <Label className="text-xs font-medium text-gray-600 dark:text-gray-400">Mô tả (Tùy chọn)</Label>
                <Textarea
                  placeholder="Mô tả ngắn về danh mục này..."
                  rows={3}
                  {...createForm.getInputProps('description')}
                  className="resize-none text-xs"
                />
              </div>

              <DialogFooter className="gap-2">
                <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
                  Hủy
                </Button>
                <Button type="submit" disabled={isSubmitting} className="bg-vca-500 hover:bg-vca-600 text-white">
                  {isSubmitting ? 'Đang tạo...' : 'Tạo danh mục'}
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>

        {/* ── Edit Dialog ── */}
        <Dialog open={editOpen} onOpenChange={setEditOpen}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Edit className="text-vca-500 h-4 w-4" />
                Chỉnh sửa danh mục
              </DialogTitle>
              <DialogDescription>Cập nhật thông tin cho danh mục "{editTarget?.name}".</DialogDescription>
            </DialogHeader>
            <form onSubmit={handleEdit} className="space-y-4 pt-2">
              <div className="flex flex-col gap-1">
                <Label className="text-xs font-medium text-gray-600 dark:text-gray-400">
                  Tên danh mục <span className="text-red-500">*</span>
                </Label>
                <Input
                  placeholder="Tên danh mục..."
                  {...editForm.getInputProps('name')}
                  onChange={(e) => {
                    editForm.setFieldValue('name', e.target.value);
                    editForm.setFieldValue('slug', generateSlug(e.target.value));
                  }}
                />
                {editForm.errors.name && <p className="text-[11px] font-medium text-red-500">{editForm.errors.name}</p>}
              </div>

              <div className="flex flex-col gap-1">
                <Label className="text-xs font-medium text-gray-600 dark:text-gray-400">
                  Đường dẫn (Slug) <span className="text-red-500">*</span>
                </Label>
                <Input placeholder="slug-danh-muc" {...editForm.getInputProps('slug')} className="font-mono text-xs" />
                {editForm.errors.slug && <p className="text-[11px] font-medium text-red-500">{editForm.errors.slug}</p>}
              </div>

              <div className="flex flex-col gap-1">
                <Label className="text-xs font-medium text-gray-600 dark:text-gray-400">Trạng thái</Label>
                <Select
                  value={editForm.values.status}
                  onValueChange={(v) => editForm.setFieldValue('status', v as 'ACTIVE' | 'INACTIVE')}
                >
                  <SelectTrigger className="text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ACTIVE" className="text-xs">
                      Hiển thị (Hoạt động)
                    </SelectItem>
                    <SelectItem value="INACTIVE" className="text-xs">
                      Ẩn (Không hoạt động)
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="flex flex-col gap-1">
                <Label className="text-xs font-medium text-gray-600 dark:text-gray-400">Mô tả (Tùy chọn)</Label>
                <Textarea
                  placeholder="Mô tả ngắn về danh mục..."
                  rows={3}
                  {...editForm.getInputProps('description')}
                  className="resize-none text-xs"
                />
              </div>

              <DialogFooter className="gap-2">
                <Button type="button" variant="outline" onClick={() => setEditOpen(false)}>
                  Hủy
                </Button>
                <Button type="submit" disabled={isSubmitting} className="bg-vca-500 hover:bg-vca-600 text-white">
                  {isSubmitting ? 'Đang lưu...' : 'Lưu thay đổi'}
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>

        {/* ── Delete Confirm Dialog ── */}
        <ConfirmDialog
          open={deleteOpen}
          onOpenChange={setDeleteOpen}
          title="Xác nhận xóa danh mục"
          description={
            deleteTarget ? (
              <div className="space-y-2">
                <p>
                  Bạn có chắc muốn xóa danh mục{' '}
                  <span className="font-semibold text-gray-900 dark:text-white">"{deleteTarget.name}"</span>?
                </p>
                {deleteTarget.productCount > 0 && (
                  <p className="border-vca-200 bg-vca-50 text-vca-700 dark:border-vca-900 dark:bg-vca-950 dark:text-vca-400 rounded-lg border p-2.5 text-xs">
                    ⚠️ Danh mục này đang có <strong>{deleteTarget.productCount} sản phẩm</strong>. Vui lòng chuyển sản phẩm sang
                    danh mục khác trước khi xóa.
                  </p>
                )}
              </div>
            ) : null
          }
          confirmLabel={isDeleting ? 'Đang xóa...' : 'Xóa danh mục'}
          variant="destructive"
          loading={isDeleting}
          onConfirm={handleDelete}
        />
      </div>
    </TooltipProvider>
  );
}

export const meta = () => [{ title: 'Danh mục — VCA TCG Admin' }];
