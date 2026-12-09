import type { Route } from './+types/_index';
import { useMemo, useState } from 'react';
import { useRevalidator } from 'react-router';
import { useForm } from '@mantine/form';
import { ChevronLeft, ChevronRight, Edit, Plus, RefreshCw, Search, ShieldCheck, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import xior from 'xior';
import { getDb } from '~/.server/db';
import { requireAdminSession } from '~/.server/guard';
import { listBadgesWithCount } from '~/.server/services/badge.service';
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
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '~/components/ui/tooltip';
import { apiErrorMessage } from '~/lib/http';

/* ─────────────────────── Color Presets ─────────────────────── */
const COLOR_PRESETS = [
  { label: 'Đỏ', value: '#ef4444' },
  { label: 'Cam', value: '#f97316' },
  { label: 'Vàng', value: '#f59e0b' },
  { label: 'Vàng nhạt', value: '#eab308' },
  { label: 'Xanh lá', value: '#22c55e' },
  { label: 'Ngọc', value: '#10b981' },
  { label: 'Xanh dương', value: '#3b82f6' },
  { label: 'Tím dương', value: '#6366f1' },
  { label: 'Tím', value: '#a855f7' },
  { label: 'Hồng', value: '#ec4899' },
  { label: 'Hồng nhạt', value: '#f43f5e' },
  { label: 'Xám', value: '#6b7280' },
];

/* ─────────────────────── Loader ─────────────────────── */
export async function loader({ request, context }: Route.LoaderArgs) {
  await requireAdminSession(request, context);
  const db = getDb(context);
  const badges = await listBadgesWithCount(db);
  return { badges };
}

type BadgeRow = {
  id: string;
  name: string;
  color: string | null;
  status: 'ACTIVE' | 'INACTIVE';
  createdAt: Date | null;
  productCount: number;
};

interface BadgeFormValues {
  name: string;
  color: string;
  status: 'ACTIVE' | 'INACTIVE';
}

/* ─────────────────────── Badge Preview ─────────────────────── */
function BadgePreview({ name, color }: { name: string; color: string }) {
  const displayName = name || 'Nhãn mẫu';
  const bg = color || '#f59e0b';

  return (
    <span
      className="inline-flex items-center rounded-full px-3 py-1 text-xs font-bold text-white shadow"
      style={{ backgroundColor: bg }}
    >
      {displayName}
    </span>
  );
}

/* ─────────────────────── Color Picker ─────────────────────── */
function ColorPicker({ value, onChange }: { value: string; onChange: (color: string) => void }) {
  return (
    <div className="space-y-2">
      {/* Preset swatches */}
      <div className="flex flex-wrap gap-2">
        {COLOR_PRESETS.map((preset) => (
          <Tooltip key={preset.value}>
            <TooltipTrigger asChild>
              <button
                type="button"
                className={`h-6 w-6 rounded-full border-2 transition-transform hover:scale-110 ${
                  value === preset.value ? 'scale-110 border-gray-900 dark:border-white' : 'border-transparent'
                }`}
                style={{ backgroundColor: preset.value }}
                onClick={() => onChange(preset.value)}
              />
            </TooltipTrigger>
            <TooltipContent side="top" className="text-[11px]">
              {preset.label}
            </TooltipContent>
          </Tooltip>
        ))}
      </div>
      {/* Custom hex input */}
      <div className="flex items-center gap-2">
        <div
          className="h-6 w-6 shrink-0 rounded-full border border-gray-200 dark:border-white/10"
          style={{ backgroundColor: value || '#f59e0b' }}
        />
        <Input value={value} onChange={(e) => onChange(e.target.value)} placeholder="#f59e0b" className="h-8 font-mono text-xs" />
      </div>
    </div>
  );
}

/* ─────────────────────── Page ─────────────────────── */
const PAGE_SIZE = 10;

export default function AdminBadgesPage({ loaderData }: Route.ComponentProps) {
  const { badges } = loaderData as { badges: BadgeRow[] };
  const { revalidate } = useRevalidator();

  /* ── Search & Filter ── */
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'ACTIVE' | 'INACTIVE'>('all');

  const filteredBadges = useMemo(() => {
    return badges.filter((badge) => {
      const matchSearch = !searchQuery.trim() || badge.name.toLowerCase().includes(searchQuery.toLowerCase());
      const matchStatus = statusFilter === 'all' || badge.status === statusFilter;
      return matchSearch && matchStatus;
    });
  }, [badges, searchQuery, statusFilter]);

  /* ── Pagination ── */
  const [currentPage, setCurrentPage] = useState(1);
  const totalPages = Math.ceil(filteredBadges.length / PAGE_SIZE) || 1;

  const pagedBadges = useMemo(() => {
    const start = (currentPage - 1) * PAGE_SIZE;
    return filteredBadges.slice(start, start + PAGE_SIZE);
  }, [filteredBadges, currentPage]);

  /* ── Create ── */
  const [createOpen, setCreateOpen] = useState(false);
  const createForm = useForm<BadgeFormValues>({
    initialValues: { name: '', color: '#f59e0b', status: 'ACTIVE' },
    validate: {
      name: (v) => (!v.trim() ? 'Tên nhãn không được để trống' : null),
    },
  });

  /* ── Edit ── */
  const [editOpen, setEditOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<BadgeRow | null>(null);
  const editForm = useForm<BadgeFormValues>({
    initialValues: { name: '', color: '#f59e0b', status: 'ACTIVE' },
    validate: {
      name: (v) => (!v.trim() ? 'Tên nhãn không được để trống' : null),
    },
  });

  /* ── Delete ── */
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<BadgeRow | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const [isSubmitting, setIsSubmitting] = useState(false);

  /* ── Handlers ── */
  const handleCreate = createForm.onSubmit(async (values) => {
    setIsSubmitting(true);
    try {
      const client = xior.create({ baseURL: '/api' });
      await client.post('/admin/badges', values);
      toast.success('Đã thêm nhãn thành công!');
      setCreateOpen(false);
      createForm.reset();
      revalidate();
    } catch {
      toast.error('Có lỗi xảy ra khi thêm nhãn');
    } finally {
      setIsSubmitting(false);
    }
  });

  const openEdit = (badge: BadgeRow) => {
    setEditTarget(badge);
    editForm.setValues({ name: badge.name, color: badge.color || '#f59e0b', status: badge.status });
    setEditOpen(true);
  };

  const handleEdit = editForm.onSubmit(async (values) => {
    if (!editTarget) return;
    setIsSubmitting(true);
    try {
      const client = xior.create({ baseURL: '/api' });
      await client.patch(`/admin/badges/${editTarget.id}`, values);
      toast.success('Đã cập nhật nhãn!');
      setEditOpen(false);
      revalidate();
    } catch (err: any) {
      toast.error(apiErrorMessage(err, 'Có lỗi xảy ra khi cập nhật nhãn'));
    } finally {
      setIsSubmitting(false);
    }
  });

  const openDelete = (badge: BadgeRow) => {
    setDeleteTarget(badge);
    setDeleteOpen(true);
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    if (deleteTarget.productCount > 0) {
      toast.error(`Không thể xóa nhãn "${deleteTarget.name}" vì đang có ${deleteTarget.productCount} sản phẩm đang sử dụng`);
      setDeleteOpen(false);
      return;
    }
    setIsDeleting(true);
    try {
      const client = xior.create({ baseURL: '/api' });
      await client.delete(`/admin/badges/${deleteTarget.id}`);
      toast.success('Đã xóa nhãn!');
      setDeleteOpen(false);
      revalidate();
    } catch (err: any) {
      const msg = err?.response?.data?.error || err?.message || 'Lỗi khi xóa nhãn';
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
              <h1 className="text-2xl font-bold tracking-tight text-gray-900 sm:text-3xl dark:text-white">Quản lý Nhãn nổi bật</h1>
              <span className="border-vca-200 bg-vca-50 text-vca-700 dark:border-vca-900 dark:bg-vca-950 dark:text-vca-400 rounded-md border px-2 py-0.5 text-xs font-semibold">
                {badges.length} nhãn
              </span>
            </div>
            <p className="text-muted-foreground mt-1 text-sm">Thiết lập nhãn hiển thị trên sản phẩm (HOT, NEW, SALE...).</p>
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
                createForm.setFieldValue('color', '#f59e0b');
                setCreateOpen(true);
              }}
              className="bg-vca-500 hover:bg-vca-600 h-9 cursor-pointer gap-2 rounded-lg px-4 text-xs font-semibold text-white shadow-xs"
            >
              <Plus className="h-4 w-4" /> Thêm nhãn mới
            </Button>
          </div>
        </div>

        {/* KPI */}
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-3">
          <Card className="rounded-xl border-0 shadow-sm dark:bg-[#161b22]">
            <CardContent className="p-4">
              <div className="text-muted-foreground text-xs font-medium">Tổng nhãn</div>
              <div className="mt-1 text-2xl font-bold text-gray-900 dark:text-white">{badges.length}</div>
            </CardContent>
          </Card>
          <Card className="rounded-xl border-0 shadow-sm dark:bg-[#161b22]">
            <CardContent className="p-4">
              <div className="text-muted-foreground text-xs font-medium">Đang sử dụng</div>
              <div className="mt-1 text-2xl font-bold text-emerald-600 dark:text-emerald-400">
                {badges.filter((b) => b.productCount > 0).length}
              </div>
            </CardContent>
          </Card>
          <Card className="rounded-xl border-0 shadow-sm dark:bg-[#161b22]">
            <CardContent className="p-4">
              <div className="text-muted-foreground text-xs font-medium">Chưa sử dụng</div>
              <div className="mt-1 text-2xl font-bold text-gray-400">{badges.filter((b) => b.productCount === 0).length}</div>
            </CardContent>
          </Card>
        </div>

        {/* Badges preview row */}
        {badges.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {badges.map((badge) => (
              <BadgePreview key={badge.id} name={badge.name} color={badge.color || '#f59e0b'} />
            ))}
          </div>
        )}

        {/* Filters */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-1 items-center gap-2">
            <div className="relative max-w-sm flex-1">
              <Search className="text-muted-foreground absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2" />
              <Input
                placeholder="Tìm nhãn theo tên..."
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
                    <th className="px-4 py-3">Preview</th>
                    <th className="px-4 py-3">Tên nhãn</th>
                    <th className="px-4 py-3">Màu sắc</th>
                    <th className="px-4 py-3 text-center">Trạng thái</th>
                    <th className="px-4 py-3 text-center">Sản phẩm</th>
                    <th className="w-14 px-4 py-3" aria-label="Thao tác" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 bg-white dark:divide-white/5 dark:bg-transparent">
                  {pagedBadges.map((badge, index) => (
                    <tr
                      key={badge.id}
                      onClick={() => openEdit(badge)}
                      className="group cursor-pointer transition-colors hover:bg-gray-50/80 dark:hover:bg-white/5"
                    >
                      <td className="text-muted-foreground px-4 py-3 text-center font-mono font-medium">
                        {(currentPage - 1) * PAGE_SIZE + index + 1}
                      </td>
                      <td className="px-4 py-3">
                        <BadgePreview name={badge.name} color={badge.color || '#f59e0b'} />
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <div
                            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg"
                            style={{ backgroundColor: `${badge.color || '#f59e0b'}20` }}
                          >
                            <ShieldCheck className="h-4 w-4" style={{ color: badge.color || '#f59e0b' }} />
                          </div>
                          <span className="font-semibold text-gray-900 dark:text-white">{badge.name}</span>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <div
                            className="h-4 w-4 rounded-full border border-gray-200 dark:border-white/10"
                            style={{ backgroundColor: badge.color || '#f59e0b' }}
                          />
                          <span className="font-mono text-[11px] text-gray-500 dark:text-gray-400">{badge.color || '#f59e0b'}</span>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-center">
                        <StatusBadge status={badge.status} />
                      </td>
                      <td className="px-4 py-3 text-center">
                        <Badge
                          className={`text-[11px] font-semibold ${
                            badge.productCount > 0
                              ? 'border-0 bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-400'
                              : 'border border-gray-200 bg-gray-50 text-gray-500 dark:border-white/10 dark:bg-white/5 dark:text-gray-400'
                          }`}
                        >
                          {badge.productCount}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-right" onClick={(e) => e.stopPropagation()}>
                        <RowActions
                          label={`Thao tác với ${badge.name}`}
                          actions={[
                            { label: 'Chỉnh sửa nhãn', icon: <Edit className="h-4 w-4" />, onSelect: () => openEdit(badge) },
                            {
                              label: 'Xoá nhãn',
                              icon: <Trash2 className="h-4 w-4" />,
                              destructive: true,
                              separated: true,
                              onSelect: () => openDelete(badge),
                            },
                          ]}
                        />
                      </td>
                    </tr>
                  ))}

                  {filteredBadges.length === 0 && (
                    <tr>
                      <td colSpan={7} className="text-muted-foreground py-16 text-center">
                        <div className="flex flex-col items-center gap-2">
                          <ShieldCheck className="h-8 w-8 opacity-30" />
                          <p>Không tìm thấy nhãn nào.</p>
                        </div>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {/* Pagination */}
            {totalPages > 1 && (
              <div className="flex items-center justify-between border-t border-gray-200/80 px-4 py-3 dark:border-white/10">
                <div className="text-muted-foreground text-xs">
                  Hiển thị {(currentPage - 1) * PAGE_SIZE + 1} - {Math.min(currentPage * PAGE_SIZE, filteredBadges.length)} /{' '}
                  {filteredBadges.length} nhãn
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
                Thêm nhãn mới
              </DialogTitle>
              <DialogDescription>Nhãn này có thể được gắn vào sản phẩm để thu hút sự chú ý.</DialogDescription>
            </DialogHeader>
            <form onSubmit={handleCreate} className="space-y-4 pt-2">
              <div className="flex flex-col gap-1">
                <Label className="text-xs font-medium text-gray-600 dark:text-gray-400">
                  Tên nhãn <span className="text-red-500">*</span>
                </Label>
                <Input placeholder="Ví dụ: HOT, NEW, LIMITED, SALE..." {...createForm.getInputProps('name')} />
                {createForm.errors.name && <p className="text-[11px] font-medium text-red-500">{createForm.errors.name}</p>}
              </div>

              <div className="flex flex-col gap-1">
                <Label className="text-xs font-medium text-gray-600 dark:text-gray-400">Màu sắc</Label>
                <ColorPicker value={createForm.values.color} onChange={(color) => createForm.setFieldValue('color', color)} />
              </div>

              {/* Preview */}
              <div className="flex items-center gap-3 rounded-lg border border-gray-100 bg-gray-50/50 p-3 dark:border-white/5 dark:bg-white/5">
                <span className="text-muted-foreground text-xs">Xem trước:</span>
                <BadgePreview name={createForm.values.name} color={createForm.values.color} />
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

              <DialogFooter className="gap-2">
                <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
                  Hủy
                </Button>
                <Button type="submit" disabled={isSubmitting} className="bg-vca-500 hover:bg-vca-600 text-white">
                  {isSubmitting ? 'Đang tạo...' : 'Tạo nhãn'}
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
                Chỉnh sửa nhãn
              </DialogTitle>
              <DialogDescription>Cập nhật thông tin cho nhãn "{editTarget?.name}".</DialogDescription>
            </DialogHeader>
            <form onSubmit={handleEdit} className="space-y-4 pt-2">
              <div className="flex flex-col gap-1">
                <Label className="text-xs font-medium text-gray-600 dark:text-gray-400">
                  Tên nhãn <span className="text-red-500">*</span>
                </Label>
                <Input placeholder="Tên nhãn..." {...editForm.getInputProps('name')} />
                {editForm.errors.name && <p className="text-[11px] font-medium text-red-500">{editForm.errors.name}</p>}
              </div>

              <div className="flex flex-col gap-1">
                <Label className="text-xs font-medium text-gray-600 dark:text-gray-400">Màu sắc</Label>
                <ColorPicker value={editForm.values.color} onChange={(color) => editForm.setFieldValue('color', color)} />
              </div>

              {/* Preview */}
              <div className="flex items-center gap-3 rounded-lg border border-gray-100 bg-gray-50/50 p-3 dark:border-white/5 dark:bg-white/5">
                <span className="text-muted-foreground text-xs">Xem trước:</span>
                <BadgePreview name={editForm.values.name} color={editForm.values.color} />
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
          title="Xác nhận xóa nhãn"
          description={
            deleteTarget ? (
              <div className="space-y-2">
                <p>
                  Bạn có chắc muốn xóa nhãn{' '}
                  <span className="font-semibold text-gray-900 dark:text-white">"{deleteTarget.name}"</span>?
                </p>
                {deleteTarget.productCount > 0 && (
                  <p className="border-vca-200 bg-vca-50 text-vca-700 dark:border-vca-900 dark:bg-vca-950 dark:text-vca-400 rounded-lg border p-2.5 text-xs">
                    ⚠️ Nhãn này đang được gắn cho <strong>{deleteTarget.productCount} sản phẩm</strong>. Vui lòng gỡ nhãn khỏi sản
                    phẩm trước khi xóa.
                  </p>
                )}
              </div>
            ) : null
          }
          confirmLabel={isDeleting ? 'Đang xóa...' : 'Xóa nhãn'}
          variant="destructive"
          loading={isDeleting}
          onConfirm={handleDelete}
        />
      </div>
    </TooltipProvider>
  );
}

export const meta = () => [{ title: 'Nhãn nổi bật — VCA TCG Admin' }];
