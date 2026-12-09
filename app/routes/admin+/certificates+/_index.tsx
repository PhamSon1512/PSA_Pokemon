import type { Route } from './+types/_index';
import type { OpsActionResult } from '~/components/admin/ops/action-result';
import type { CertStatus } from '~/components/admin/ops/certificate-input';
import type { CertRow } from '~/components/admin/ops/certificate-ui';
import { useEffect, useState } from 'react';
import { data, useSearchParams } from 'react-router';
import { ExternalLink, Eye, Pencil, Plus, RefreshCw, ShieldCheck, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { getDb } from '~/.server/db';
import { requireAdminSession } from '~/.server/guard';
import { recordAuditLog } from '~/.server/services/audit-log.service';
import {
  adminListCertificates,
  createCard,
  deleteCard,
  findCardByCertNumberAny,
  getCardById,
  updateCard,
} from '~/.server/services/card.service';
import { BulkBar, DataPager, RowActions, SelectBox } from '~/components/admin/kit';
import { errorMessage, opsFail, opsOk } from '~/components/admin/ops/action-result';
import { CERT_STATUS_META, CERT_STATUSES, validateCertificate } from '~/components/admin/ops/certificate-input';
import {
  CertificateDetailSheet,
  CertificateFormSheet,
  CertStatusBadge,
  CertThumb,
  publicCertUrl,
} from '~/components/admin/ops/certificate-ui';
import {
  FilterChips,
  fmtDate,
  KpiStrip,
  NoRows,
  OpsHeader,
  OpsRouteError,
  OpsToolbar,
  SkeletonRows,
  td,
  th,
  useListLoading,
  useOpsAction,
  useUrlList,
} from '~/components/admin/ops/ops-ui';
import { Button } from '~/components/ui/button';
import { ConfirmDialog } from '~/components/ui/confirm-dialog';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '~/components/ui/dialog';
import { EmptyBlock } from '~/components/ui/list-controls';
import { cn } from '~/lib/utils';

export async function loader({ request, context }: Route.LoaderArgs) {
  const { headers } = await requireAdminSession(request, context);
  const url = new URL(request.url);
  const db = getDb(context) as any;
  const viewId = url.searchParams.get('view');
  const [list, detail] = await Promise.all([
    adminListCertificates(db, {
      q: (url.searchParams.get('q') ?? '').slice(0, 80),
      status: url.searchParams.get('status') ?? 'all',
      page: Number(url.searchParams.get('page')) || 1,
      size: Number(url.searchParams.get('size')) || 20,
    }),
    viewId ? getCardById(db, viewId) : Promise.resolve(null),
  ]);
  return data({ ...list, detail }, headers ? { headers } : undefined);
}

async function certConflict(db: any, certNumber: string, selfId?: string) {
  const other = await findCardByCertNumberAny(db, certNumber);
  if (!other || other.id === selfId) return null;
  return other.deletedAt
    ? `Số ${certNumber} đã dùng cho chứng nhận "${other.cardName}" (đã xóa). Hãy dùng số khác.`
    : `Số ${certNumber} đã thuộc chứng nhận "${other.cardName}". Mỗi số chỉ dùng cho một thẻ.`;
}

export async function action({ request, context }: Route.ActionArgs): Promise<OpsActionResult> {
  const { user } = await requireAdminSession(request, context);
  const db = getDb(context) as any;
  const ip = request.headers.get('cf-connecting-ip');
  let body: any;
  try {
    body = await request.json();
  } catch {
    return opsFail('Dữ liệu gửi lên không hợp lệ');
  }
  const audit = (action: string, id: string, summary: string) =>
    recordAuditLog(db, { actorId: user.id, actorEmail: user.email, action, resource: 'cards', resourceId: id, summary, ip });
  try {
    switch (body.intent) {
      case 'create':
      case 'update': {
        const { errors, values } = validateCertificate(body);
        if (Object.keys(errors).length) return opsFail('Vui lòng sửa các ô báo lỗi', errors as Record<string, string>);
        const id = body.intent === 'update' ? String(body.id) : undefined;
        if (id && !(await getCardById(db, id))) return opsFail('Chứng nhận này không còn tồn tại (có thể đã bị xóa)');
        const conflict = await certConflict(db, values.certNumber, id);
        if (conflict) return opsFail('Số chứng nhận bị trùng', { certNumber: conflict });
        if (id) {
          await updateCard(db, id, values, user.id);
          await audit('certificate.update', id, `Sửa chứng nhận #${values.certNumber} — ${values.cardName}`);
          return opsOk(`Đã lưu chứng nhận #${values.certNumber}`, { id });
        }
        const card = await createCard(db, values, user.id);
        await audit('certificate.create', card.id, `Thêm chứng nhận #${values.certNumber} — ${values.cardName}`);
        return opsOk(`Đã thêm chứng nhận #${values.certNumber}`, { id: card.id });
      }
      case 'delete': {
        const ids: string[] = (Array.isArray(body.ids) ? body.ids : [body.id]).map(String).slice(0, 100);
        let done = 0;
        for (const id of ids) {
          const card = await getCardById(db, id);
          if (!card) continue;
          await deleteCard(db, id, user.id);
          await audit('certificate.delete', id, `Xóa chứng nhận #${card.certNumber} — ${card.cardName}`);
          done++;
        }
        if (!done) return opsFail('Không tìm thấy chứng nhận để xóa');
        return opsOk(done > 1 ? `Đã xóa ${done} chứng nhận` : 'Đã xóa chứng nhận', { done });
      }
      case 'bulkStatus': {
        const status = String(body.status) as CertStatus;
        if (!CERT_STATUSES.includes(status)) return opsFail('Chọn trạng thái hợp lệ');
        const ids: string[] = (Array.isArray(body.ids) ? body.ids : []).map(String).slice(0, 100);
        let done = 0;
        for (const id of ids) {
          const card = await getCardById(db, id);
          if (!card || card.status === status) continue;
          await updateCard(db, id, { status }, user.id);
          await audit(
            'certificate.status',
            id,
            `Chứng nhận #${card.certNumber}: ${CERT_STATUS_META[card.status as CertStatus]?.label} → ${CERT_STATUS_META[status].label}`,
          );
          done++;
        }
        return opsOk(
          done
            ? `Đã chuyển ${done} chứng nhận sang "${CERT_STATUS_META[status].label}"`
            : 'Các chứng nhận đã chọn đã ở trạng thái này',
          { done },
        );
      }
      default:
        return opsFail('Thao tác không được hỗ trợ');
    }
  } catch (err) {
    const msg = String((err as any)?.message ?? '') + String((err as any)?.cause?.message ?? '');
    if (msg.includes('UNIQUE') && msg.includes('cert_number'))
      return opsFail('Số chứng nhận bị trùng', { certNumber: 'Số chứng nhận này đã được dùng. Hãy dùng số khác.' });
    return opsFail(errorMessage(err));
  }
}

export const meta: Route.MetaFunction = () => [{ title: 'Chứng nhận — VCA TCG Admin' }];

export function ErrorBoundary() {
  return <OpsRouteError title="Chứng nhận" />;
}

export default function AdminCertificatesPage({ loaderData }: Route.ComponentProps) {
  const { items, total, counts, detail } = loaderData as unknown as {
    items: CertRow[];
    total: number;
    counts: Record<string, number>;
    detail: CertRow | null;
  };
  const list = useUrlList();
  const loading = useListLoading();
  const { run, busy } = useOpsAction();
  const [params, setParams] = useSearchParams();
  const viewId = params.get('view');

  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<CertRow | null>(null);
  const [deleteIds, setDeleteIds] = useState<CertRow[] | null>(null);
  const [bulkStatusOpen, setBulkStatusOpen] = useState(false);
  const [bulkStatus, setBulkStatus] = useState<CertStatus | ''>('');

  useEffect(() => {
    const ids = new Set(items.map((i) => i.id));
    setSelected((prev) => new Set([...prev].filter((id) => ids.has(id))));
  }, [items]);

  const openView = (id: string | null) =>
    setParams(
      (prev) => {
        const p = new URLSearchParams(prev);
        if (id) p.set('view', id);
        else p.delete('view');
        return p;
      },
      { preventScrollReset: true },
    );

  const all = Object.values(counts).reduce((a, b) => a + b, 0);
  const pageCount = Math.max(1, Math.ceil(total / list.size));
  const allOnPage = items.length > 0 && items.every((i) => selected.has(i.id));
  const someOnPage = items.some((i) => selected.has(i.id));
  const colCount = 10;
  const openCreate = () => {
    setEditing(null);
    setFormOpen(true);
  };

  return (
    <div className="space-y-5">
      <OpsHeader
        icon={<ShieldCheck className="h-5 w-5" />}
        title="Chứng nhận"
        description="Thẻ đã chấm điểm. Khách nhập số chứng nhận trên trang tra cứu để kiểm tra thẻ thật và xem điểm."
        actions={
          <>
            <Button type="button" variant="outline" asChild>
              <a href="/verify" target="_blank" rel="noreferrer">
                <ExternalLink className="mr-1.5 h-4 w-4" /> Trang tra cứu
              </a>
            </Button>
            <Button type="button" onClick={openCreate}>
              <Plus className="mr-1.5 h-4 w-4" /> Thêm chứng nhận
            </Button>
          </>
        }
      />

      <KpiStrip
        items={[
          {
            key: 'all',
            label: 'Tất cả chứng nhận',
            value: all.toLocaleString('vi-VN'),
            tone: 'brand',
            active: list.status === 'all',
            onClick: () => list.setStatus('all'),
          },
          ...CERT_STATUSES.map((s) => ({
            key: s,
            label: CERT_STATUS_META[s].label,
            value: (counts[s] ?? 0).toLocaleString('vi-VN'),
            tone: CERT_STATUS_META[s].tone,
            active: list.status === s,
            onClick: () => list.setStatus(list.status === s ? 'all' : s),
          })),
        ]}
      />

      <section className="border-line overflow-hidden rounded-2xl border bg-white dark:border-white/10 dark:bg-[#171c22]">
        <OpsToolbar
          search={list.search}
          onSearch={list.setSearch}
          placeholder="Số chứng nhận, tên thẻ, bộ, nhân vật…"
          filters={
            <select
              aria-label="Lọc theo trạng thái"
              value={list.status}
              onChange={(e) => list.setStatus(e.target.value)}
              className="border-line h-10 cursor-pointer rounded-xl border bg-white px-3 text-[13px] dark:bg-white/[0.03]"
            >
              <option value="all">Mọi trạng thái</option>
              {CERT_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {CERT_STATUS_META[s].label}
                </option>
              ))}
            </select>
          }
          resultText={`${total.toLocaleString('vi-VN')} chứng nhận`}
        />
        <FilterChips
          chips={[
            ...(list.q ? [{ label: `Từ khóa: "${list.q}"`, onRemove: () => list.setSearch('') }] : []),
            ...(list.status !== 'all'
              ? [
                  {
                    label: `Trạng thái: ${CERT_STATUS_META[list.status as CertStatus]?.label ?? list.status}`,
                    onRemove: () => list.setStatus('all'),
                  },
                ]
              : []),
          ]}
          onReset={list.reset}
        />
        {selected.size > 0 && (
          <div className="px-4 pt-3">
            <BulkBar count={selected.size} onClear={() => setSelected(new Set())}>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  setBulkStatus('');
                  setBulkStatusOpen(true);
                }}
              >
                <RefreshCw className="mr-1.5 h-3.5 w-3.5" /> Đổi trạng thái
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="text-red-600"
                onClick={() => setDeleteIds(items.filter((i) => selected.has(i.id)))}
              >
                <Trash2 className="mr-1.5 h-3.5 w-3.5" /> Xóa {selected.size}
              </Button>
            </BulkBar>
          </div>
        )}
        <div className="overflow-x-auto">
          <table className="w-full text-[13px]">
            <thead className="bg-[#fafbfd] dark:bg-white/[0.02]">
              <tr>
                <th className={cn(th, 'w-10')}>
                  <SelectBox
                    checked={allOnPage}
                    indeterminate={someOnPage}
                    onChange={() => setSelected(allOnPage ? new Set() : new Set(items.map((i) => i.id)))}
                    label="Chọn tất cả chứng nhận trên trang này"
                  />
                </th>
                <th className={cn(th, 'w-12')}>STT</th>
                <th className={cn(th, 'w-14')}>Ảnh</th>
                <th className={th}>Số chứng nhận</th>
                <th className={th}>Tên thẻ</th>
                <th className={cn(th, 'hidden lg:table-cell')}>Bộ</th>
                <th className={th}>Điểm</th>
                <th className={th}>Trạng thái</th>
                <th className={cn(th, 'hidden md:table-cell')}>Ngày tạo</th>
                <th className={cn(th, 'w-12')}>
                  <span className="sr-only">Thao tác</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <SkeletonRows cols={colCount} rows={Math.min(list.size, 8)} />
              ) : items.length === 0 ? (
                <NoRows cols={colCount}>
                  {list.hasFilters ? (
                    <EmptyBlock
                      icon={<ShieldCheck className="h-5 w-5" />}
                      title="Không có chứng nhận nào khớp bộ lọc"
                      hint={
                        list.q ? `Không tìm thấy "${list.q}". Thử số chứng nhận hoặc tên thẻ khác.` : 'Thử chọn trạng thái khác.'
                      }
                      action={
                        <Button type="button" variant="outline" onClick={list.reset}>
                          Xóa bộ lọc
                        </Button>
                      }
                    />
                  ) : (
                    <EmptyBlock
                      icon={<ShieldCheck className="h-5 w-5" />}
                      title="Chưa có chứng nhận nào"
                      hint="Chứng nhận được tạo tự động khi hoàn tất chấm điểm, hoặc bạn có thể thêm tay."
                      action={
                        <Button type="button" onClick={openCreate}>
                          <Plus className="mr-1.5 h-4 w-4" /> Thêm chứng nhận
                        </Button>
                      }
                    />
                  )}
                </NoRows>
              ) : (
                items.map((c, idx) => (
                  <tr
                    key={c.id}
                    onClick={() => openView(c.id)}
                    className={cn(
                      'group border-line hover:bg-vca-50/40 cursor-pointer border-t transition dark:border-white/5 dark:hover:bg-white/[0.03]',
                      selected.has(c.id) && 'bg-vca-50/60 dark:bg-white/5',
                    )}
                  >
                    <td className={td} onClick={(e) => e.stopPropagation()}>
                      <SelectBox
                        checked={selected.has(c.id)}
                        onChange={() =>
                          setSelected((prev) => {
                            const s = new Set(prev);
                            if (s.has(c.id)) s.delete(c.id);
                            else s.add(c.id);
                            return s;
                          })
                        }
                        label={`Chọn chứng nhận ${c.certNumber}`}
                      />
                    </td>
                    <td className={cn(td, 'text-[#7a8196] tabular-nums')}>{(list.page - 1) * list.size + idx + 1}</td>
                    <td className={td}>
                      <CertThumb url={c.frontImage} name={c.cardName} />
                    </td>
                    <td className={td}>
                      <a
                        href={`?view=${c.id}`}
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          openView(c.id);
                        }}
                        className="text-text-main font-mono text-[12.5px] font-bold hover:underline dark:text-white"
                      >
                        #{c.certNumber}
                      </a>
                    </td>
                    <td className={td}>
                      <div className="text-text-main max-w-[260px] truncate font-semibold dark:text-white">{c.cardName}</div>
                      <div className="text-[11.5px] text-[#7a8196]">{[c.year, c.cardNumber].filter(Boolean).join(' · ')}</div>
                    </td>
                    <td className={cn(td, 'hidden max-w-[200px] truncate lg:table-cell')}>
                      {c.brandTitle || <span className="text-[#9aa1b3]">—</span>}
                    </td>
                    <td className={cn(td, 'font-semibold whitespace-nowrap')}>
                      {c.itemGrade || <span className="font-normal text-[#9aa1b3]">—</span>}
                    </td>
                    <td className={td}>
                      <CertStatusBadge status={c.status} />
                    </td>
                    <td className={cn(td, 'hidden text-[12px] text-[#7a8196] md:table-cell')}>{fmtDate(c.createdAt)}</td>
                    <td className={cn(td, 'text-right')} onClick={(e) => e.stopPropagation()}>
                      <RowActions
                        label={`Thao tác chứng nhận ${c.certNumber}`}
                        actions={[
                          { label: 'Xem chi tiết', icon: <Eye className="h-4 w-4" />, onSelect: () => openView(c.id) },
                          {
                            label: 'Sửa',
                            icon: <Pencil className="h-4 w-4" />,
                            onSelect: () => {
                              setEditing(c);
                              setFormOpen(true);
                            },
                          },
                          {
                            label: 'Xem trang tra cứu công khai',
                            icon: <ExternalLink className="h-4 w-4" />,
                            onSelect: () => window.open(publicCertUrl(c.certNumber), '_blank', 'noopener'),
                          },
                          {
                            label: 'Xóa',
                            icon: <Trash2 className="h-4 w-4" />,
                            destructive: true,
                            separated: true,
                            onSelect: () => setDeleteIds([c]),
                          },
                        ]}
                      />
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <DataPager
          page={list.page}
          pageCount={pageCount}
          pageSize={list.size}
          shown={total}
          onPage={list.setPage}
          onPageSize={list.setSize}
          unit="chứng nhận"
        />
      </section>

      <CertificateDetailSheet
        cert={detail && detail.id === viewId ? detail : null}
        onOpenChange={(o) => !o && openView(null)}
        onEdit={() => {
          if (detail) {
            setEditing(detail);
            setFormOpen(true);
          }
        }}
        onDelete={() => detail && setDeleteIds([detail])}
      />

      <CertificateFormSheet
        open={formOpen}
        onOpenChange={setFormOpen}
        editing={editing}
        run={run}
        busy={busy}
        onSaved={(id) => {
          setFormOpen(false);
          if (id && !editing) openView(id);
        }}
      />

      <ConfirmDialog
        open={Boolean(deleteIds)}
        onOpenChange={(o) => !o && setDeleteIds(null)}
        title={
          deleteIds && deleteIds.length > 1
            ? `Xóa ${deleteIds.length} chứng nhận?`
            : `Xóa chứng nhận #${deleteIds?.[0]?.certNumber ?? ''}?`
        }
        description={
          <>
            {deleteIds && deleteIds.length > 1 ? (
              <>
                Các chứng nhận:{' '}
                {deleteIds
                  .slice(0, 5)
                  .map((d) => `#${d.certNumber}`)
                  .join(', ')}
                {deleteIds.length > 5 ? '…' : ''}.{' '}
              </>
            ) : (
              <>"{deleteIds?.[0]?.cardName}". </>
            )}
            Khách sẽ không tra cứu được nữa và số chứng nhận không dùng lại được cho thẻ khác. Lịch sử vẫn lưu trong nhật ký.
          </>
        }
        confirmLabel="Xóa chứng nhận"
        loading={busy}
        onConfirm={async () => {
          const ids = (deleteIds ?? []).map((d) => d.id);
          const res = await run({ intent: 'delete', ids });
          if (res.ok) {
            toast.success(res.message);
            if (viewId && ids.includes(viewId)) openView(null);
            setSelected(new Set());
            setDeleteIds(null);
          } else toast.error(res.message);
        }}
      />

      <Dialog open={bulkStatusOpen} onOpenChange={(o) => !busy && setBulkStatusOpen(o)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Đổi trạng thái {selected.size} chứng nhận</DialogTitle>
            <DialogDescription>Áp dụng cho các chứng nhận đang chọn trên trang này.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-2" role="radiogroup" aria-label="Trạng thái mới">
            {CERT_STATUSES.map((s) => (
              <button
                key={s}
                type="button"
                role="radio"
                aria-checked={bulkStatus === s}
                onClick={() => setBulkStatus(s)}
                className={cn(
                  'cursor-pointer rounded-xl border px-3 py-2 text-left text-[13px] transition',
                  bulkStatus === s
                    ? 'border-vca-600 bg-vca-50 dark:border-gold-400 dark:bg-white/10'
                    : 'border-line hover:border-vca-500/50 dark:border-white/10',
                )}
              >
                <span className="font-semibold">{CERT_STATUS_META[s].label}</span>
                <span className="block text-[11.5px] text-[#7a8196]">{CERT_STATUS_META[s].hint}</span>
              </button>
            ))}
          </div>
          {!bulkStatus && <p className="text-[12px] text-[#7a8196]">Chọn một trạng thái để áp dụng.</p>}
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" disabled={busy} onClick={() => setBulkStatusOpen(false)}>
              Đóng
            </Button>
            <Button
              type="button"
              disabled={busy || !bulkStatus}
              onClick={async () => {
                const res = await run({ intent: 'bulkStatus', ids: [...selected], status: bulkStatus });
                if (res.ok) {
                  toast.success(res.message);
                  setBulkStatusOpen(false);
                  setSelected(new Set());
                } else toast.error(res.message);
              }}
            >
              Áp dụng
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
