/** Chứng nhận — detail sheet and create/edit form sheet. */
import type { OpsActionResult } from './action-result';
import type { CertificateErrors, CertificateInput, CertStatus } from './certificate-input';
import type { cards } from '~/models/card';
import { useEffect, useRef, useState } from 'react';
import { ExternalLink, ImageOff, Loader2, Pencil, Save, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { FieldError, FieldLabel, ImageDropzone } from '~/components/admin/kit';
import { Button } from '~/components/ui/button';
import { ConfirmDialog } from '~/components/ui/confirm-dialog';
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from '~/components/ui/sheet';
import { StatusBadge } from '~/components/ui/status-badge';
import { cn } from '~/lib/utils';
import { CERT_STATUS_META, CERT_STATUSES, EMPTY_CERTIFICATE, normalizeCertNumber, validateCertificate } from './certificate-input';
import { Field, fmtDateTime, inputCls, SheetSection } from './ops-ui';

export type CertRow = typeof cards.$inferSelect;

export const publicCertUrl = (certNumber: string) => `/verify/${encodeURIComponent(certNumber)}`;

export function CertThumb({ url, name, className }: { url?: string | null; name: string; className?: string }) {
  return url ? (
    <img
      src={url}
      alt={name}
      loading="lazy"
      className={cn('border-line h-14 w-10 shrink-0 rounded-md border bg-white object-contain', className)}
    />
  ) : (
    <span
      className={cn(
        'border-line grid h-14 w-10 shrink-0 place-items-center rounded-md border bg-gray-50 text-[#9aa1b3] dark:bg-white/5',
        className,
      )}
    >
      <ImageOff className="h-4 w-4" />
    </span>
  );
}

export function CertStatusBadge({ status }: { status: string }) {
  const m = CERT_STATUS_META[status as CertStatus];
  return <StatusBadge status={status} label={m?.label ?? status} tone={m?.tone ?? 'neutral'} />;
}

/* ───────────── Detail ───────────── */

export function CertificateDetailSheet({
  cert,
  onOpenChange,
  onEdit,
  onDelete,
}: {
  cert: CertRow | null;
  onOpenChange: (v: boolean) => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const c = cert;
  return (
    <Sheet open={Boolean(c)} onOpenChange={onOpenChange}>
      <SheetContent className="w-full gap-0 overflow-y-auto sm:max-w-xl">
        <SheetHeader className="border-line border-b px-5 py-4 dark:border-white/10">
          <SheetTitle className="flex flex-wrap items-center gap-2">
            <span className="font-mono">#{c?.certNumber}</span>
            {c && <CertStatusBadge status={c.status} />}
          </SheetTitle>
          <SheetDescription>{c?.cardName}</SheetDescription>
        </SheetHeader>
        {c && (
          <div className="space-y-4 p-5">
            <div className="grid grid-cols-2 gap-3">
              {(['frontImage', 'backImage'] as const).map((k) => (
                <figure key={k} className="border-line overflow-hidden rounded-2xl border bg-[#fafbfd] dark:bg-white/5">
                  {c[k] ? (
                    <a href={c[k]!} target="_blank" rel="noreferrer">
                      <img
                        src={c[k]!}
                        alt={`${k === 'frontImage' ? 'Mặt trước' : 'Mặt sau'} ${c.cardName}`}
                        className="aspect-[3/4] w-full object-contain"
                      />
                    </a>
                  ) : (
                    <div className="grid aspect-[3/4] place-items-center text-[12px] text-[#9aa1b3]">Chưa có ảnh</div>
                  )}
                  <figcaption className="border-line border-t px-3 py-1.5 text-center text-[11.5px] text-[#7a8196]">
                    {k === 'frontImage' ? 'Mặt trước' : 'Mặt sau'}
                  </figcaption>
                </figure>
              ))}
            </div>
            <a
              href={publicCertUrl(c.certNumber)}
              target="_blank"
              rel="noreferrer"
              className="text-vca-700 dark:text-gold-300 inline-flex items-center gap-1.5 text-[13px] font-semibold hover:underline"
            >
              <ExternalLink className="h-4 w-4" /> Xem trang tra cứu công khai
            </a>
            <SheetSection title="Thông tin thẻ">
              <dl className="grid grid-cols-2 gap-3">
                <Field label="Tên thẻ" className="col-span-2">
                  {c.cardName}
                </Field>
                <Field label="Điểm (grade)">{c.itemGrade}</Field>
                <Field label="Loại nhãn">{c.labelType}</Field>
                <Field label="Năm">{c.year}</Field>
                <Field label="Bộ / thương hiệu">{c.brandTitle}</Field>
                <Field label="Nhân vật / chủ đề">{c.subject}</Field>
                <Field label="Số thẻ">{c.cardNumber}</Field>
                <Field label="Danh mục">{c.category}</Field>
                <Field label="Biến thể">{c.varietyPedigree}</Field>
                <Field label="Mã vạch mặt sau" className="col-span-2">
                  {c.reverseCertBarcode}
                </Field>
              </dl>
            </SheetSection>
            <SheetSection title="Thống kê PSA">
              <dl className="grid grid-cols-3 gap-3">
                <Field label="Giá ước tính">{c.psaEstimate}</Field>
                <Field label="Số lượng cùng điểm">{c.psaPopulation?.toLocaleString('vi-VN')}</Field>
                <Field label="Số lượng điểm cao hơn">{c.psaPopHigher?.toLocaleString('vi-VN')}</Field>
              </dl>
            </SheetSection>
            <SheetSection title="Lưu vết">
              <dl className="grid grid-cols-2 gap-3">
                <Field label="Tạo lúc">{fmtDateTime(c.createdAt)}</Field>
                <Field label="Sửa lần cuối">{c.updatedAt ? fmtDateTime(c.updatedAt) : null}</Field>
              </dl>
            </SheetSection>
          </div>
        )}
        {c && (
          <SheetFooter className="border-line bg-background sticky bottom-0 flex-row justify-between gap-2 border-t px-5 py-3 dark:border-white/10">
            <Button type="button" variant="outline" className="text-red-600" onClick={onDelete}>
              <Trash2 className="mr-1.5 h-4 w-4" /> Xóa
            </Button>
            <Button type="button" onClick={onEdit}>
              <Pencil className="mr-1.5 h-4 w-4" /> Sửa chứng nhận
            </Button>
          </SheetFooter>
        )}
      </SheetContent>
    </Sheet>
  );
}

/* ───────────── Form ───────────── */

const toForm = (c: CertRow): CertificateInput => ({
  certNumber: c.certNumber,
  cardName: c.cardName,
  status: c.status as CertStatus,
  itemGrade: c.itemGrade ?? '',
  labelType: c.labelType ?? '',
  year: c.year ?? '',
  brandTitle: c.brandTitle ?? '',
  subject: c.subject ?? '',
  cardNumber: c.cardNumber ?? '',
  category: c.category ?? '',
  varietyPedigree: c.varietyPedigree ?? '',
  reverseCertBarcode: c.reverseCertBarcode ?? '',
  psaEstimate: c.psaEstimate ?? '',
  psaPopulation: c.psaPopulation != null ? String(c.psaPopulation) : '',
  psaPopHigher: c.psaPopHigher != null ? String(c.psaPopHigher) : '',
  frontImage: c.frontImage,
  backImage: c.backImage,
});

const TEXT_FIELDS: { k: keyof CertificateInput; label: string; placeholder?: string; span?: boolean; mode?: 'numeric' }[] = [
  { k: 'itemGrade', label: 'Điểm (grade)', placeholder: 'VD: GEM MT 10' },
  { k: 'labelType', label: 'Loại nhãn', placeholder: 'VD: Standard, Gold Label' },
  { k: 'year', label: 'Năm phát hành', placeholder: 'VD: 1999', mode: 'numeric' },
  { k: 'brandTitle', label: 'Bộ / thương hiệu', placeholder: 'VD: Pokemon Base Set' },
  { k: 'subject', label: 'Nhân vật / chủ đề', placeholder: 'VD: Charizard' },
  { k: 'cardNumber', label: 'Số thẻ trong bộ', placeholder: 'VD: 4/102' },
  { k: 'category', label: 'Danh mục', placeholder: 'VD: TCG CARDS' },
  { k: 'varietyPedigree', label: 'Biến thể', placeholder: 'VD: 1st Edition, Holo' },
  { k: 'reverseCertBarcode', label: 'Mã vạch mặt sau', span: true },
];

export function CertificateFormSheet({
  open,
  onOpenChange,
  editing,
  run,
  busy,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  editing: CertRow | null;
  run: (p: Record<string, unknown>) => Promise<OpsActionResult>;
  busy: boolean;
  onSaved: (id?: string) => void;
}) {
  const [v, setV] = useState<CertificateInput>(EMPTY_CERTIFICATE);
  const [errors, setErrors] = useState<CertificateErrors & { form?: string }>({});
  const [discardAsk, setDiscardAsk] = useState(false);
  const initial = useRef('');

  useEffect(() => {
    if (!open) return;
    const start = editing ? toForm(editing) : EMPTY_CERTIFICATE;
    setV(start);
    initial.current = JSON.stringify(start);
    setErrors({});
  }, [open, editing?.id]);

  const dirty = JSON.stringify(v) !== initial.current;
  const set = <K extends keyof CertificateInput>(k: K, val: CertificateInput[K]) => {
    setV((x) => ({ ...x, [k]: val }));
    if (errors[k]) setErrors((e) => ({ ...e, [k]: undefined }));
  };
  const blurCheck = (k: keyof CertificateInput) => {
    const { errors: e } = validateCertificate(v);
    if (e[k] && String(v[k] ?? '').trim()) setErrors((x) => ({ ...x, [k]: e[k] }));
  };

  const close = (o: boolean) => {
    if (o) return;
    if (busy) return;
    if (dirty) setDiscardAsk(true);
    else onOpenChange(false);
  };

  const submit = async () => {
    const { errors: e } = validateCertificate(v);
    if (Object.keys(e).length) {
      setErrors({ ...e, form: `Còn ${Object.keys(e).length} ô cần sửa` });
      document.getElementById(`cf-${Object.keys(e)[0]}`)?.focus();
      return;
    }
    const res = await run({ intent: editing ? 'update' : 'create', id: editing?.id, ...v });
    if (res.ok) {
      toast.success(res.message);
      initial.current = JSON.stringify(v);
      onSaved(res.id);
    } else {
      setErrors({ ...(res.fieldErrors ?? {}), form: res.message });
      const first = Object.keys(res.fieldErrors ?? {})[0];
      if (first) document.getElementById(`cf-${first}`)?.focus();
    }
  };

  return (
    <>
      <Sheet open={open} onOpenChange={close}>
        <SheetContent className="w-full gap-0 overflow-y-auto sm:max-w-2xl">
          <SheetHeader className="border-line border-b px-5 py-4 dark:border-white/10">
            <SheetTitle>{editing ? `Sửa chứng nhận #${editing.certNumber}` : 'Thêm chứng nhận'}</SheetTitle>
            <SheetDescription>Thông tin này hiển thị trên trang tra cứu công khai khi khách nhập số chứng nhận.</SheetDescription>
          </SheetHeader>
          <form
            noValidate
            className="space-y-5 p-5"
            onSubmit={(e) => {
              e.preventDefault();
              void submit();
            }}
          >
            {errors.form && (
              <div
                role="alert"
                className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-[13px] text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300"
              >
                {errors.form}
              </div>
            )}
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <FieldLabel htmlFor="cf-certNumber" required>
                  Số chứng nhận
                </FieldLabel>
                <input
                  id="cf-certNumber"
                  className={cn(inputCls, 'font-mono')}
                  value={v.certNumber}
                  placeholder="VD: 135618180"
                  aria-invalid={!!errors.certNumber}
                  aria-describedby="cf-certNumber-hint"
                  onChange={(e) => set('certNumber', e.target.value)}
                  onBlur={() => {
                    if (v.certNumber) set('certNumber', normalizeCertNumber(v.certNumber));
                    blurCheck('certNumber');
                  }}
                />
                {errors.certNumber ? (
                  <FieldError>{errors.certNumber}</FieldError>
                ) : (
                  <p id="cf-certNumber-hint" className="mt-1 text-[11.5px] text-[#7a8196]">
                    Mỗi số chỉ dùng cho một thẻ. Khoảng trắng và dấu # được bỏ tự động.
                  </p>
                )}
              </div>
              <div>
                <FieldLabel htmlFor="cf-status" required>
                  Trạng thái
                </FieldLabel>
                <select
                  id="cf-status"
                  className={cn(inputCls, 'cursor-pointer')}
                  value={v.status}
                  aria-invalid={!!errors.status}
                  onChange={(e) => set('status', e.target.value as CertStatus)}
                >
                  {CERT_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {CERT_STATUS_META[s].label} — {CERT_STATUS_META[s].hint}
                    </option>
                  ))}
                </select>
                <FieldError>{errors.status}</FieldError>
              </div>
            </div>
            <div>
              <FieldLabel htmlFor="cf-cardName" required count={v.cardName.length} max={200}>
                Tên thẻ
              </FieldLabel>
              <input
                id="cf-cardName"
                className={inputCls}
                value={v.cardName}
                maxLength={200}
                placeholder="VD: Charizard Holo 1st Edition"
                aria-invalid={!!errors.cardName}
                onChange={(e) => set('cardName', e.target.value)}
              />
              <FieldError>{errors.cardName}</FieldError>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <FieldLabel htmlFor="cf-frontImage">Ảnh mặt trước</FieldLabel>
                <ImageDropzone
                  id="cf-frontImage"
                  value={v.frontImage}
                  onChange={(url) => set('frontImage', url)}
                  aspect="aspect-[3/4]"
                />
              </div>
              <div>
                <FieldLabel htmlFor="cf-backImage">Ảnh mặt sau</FieldLabel>
                <ImageDropzone
                  id="cf-backImage"
                  value={v.backImage}
                  onChange={(url) => set('backImage', url)}
                  aspect="aspect-[3/4]"
                />
              </div>
            </div>
            <fieldset className="grid gap-4 sm:grid-cols-2">
              <legend className="text-text-main mb-2 text-[13px] font-bold">Thông tin thẻ</legend>
              {TEXT_FIELDS.map((f) => (
                <div key={f.k} className={f.span ? 'sm:col-span-2' : undefined}>
                  <FieldLabel htmlFor={`cf-${f.k}`}>{f.label}</FieldLabel>
                  <input
                    id={`cf-${f.k}`}
                    className={inputCls}
                    inputMode={f.mode}
                    value={String(v[f.k] ?? '')}
                    placeholder={f.placeholder}
                    aria-invalid={!!errors[f.k]}
                    onChange={(e) => set(f.k, e.target.value as never)}
                    onBlur={() => blurCheck(f.k)}
                  />
                  <FieldError>{errors[f.k]}</FieldError>
                </div>
              ))}
            </fieldset>
            <fieldset className="grid gap-4 sm:grid-cols-3">
              <legend className="text-text-main mb-2 text-[13px] font-bold">Thống kê PSA</legend>
              <div>
                <FieldLabel htmlFor="cf-psaEstimate">Giá ước tính</FieldLabel>
                <input
                  id="cf-psaEstimate"
                  className={inputCls}
                  value={v.psaEstimate}
                  placeholder="VD: $1,200"
                  onChange={(e) => set('psaEstimate', e.target.value)}
                />
              </div>
              <div>
                <FieldLabel htmlFor="cf-psaPopulation">Số lượng cùng điểm</FieldLabel>
                <input
                  id="cf-psaPopulation"
                  className={inputCls}
                  inputMode="numeric"
                  value={v.psaPopulation}
                  aria-invalid={!!errors.psaPopulation}
                  onChange={(e) => set('psaPopulation', e.target.value)}
                  onBlur={() => blurCheck('psaPopulation')}
                />
                <FieldError>{errors.psaPopulation}</FieldError>
              </div>
              <div>
                <FieldLabel htmlFor="cf-psaPopHigher">Số lượng điểm cao hơn</FieldLabel>
                <input
                  id="cf-psaPopHigher"
                  className={inputCls}
                  inputMode="numeric"
                  value={v.psaPopHigher}
                  aria-invalid={!!errors.psaPopHigher}
                  onChange={(e) => set('psaPopHigher', e.target.value)}
                  onBlur={() => blurCheck('psaPopHigher')}
                />
                <FieldError>{errors.psaPopHigher}</FieldError>
              </div>
            </fieldset>
            <SheetFooter className="border-line bg-background sticky bottom-0 -mx-5 flex-row items-center justify-end gap-2 border-t px-5 py-3 dark:border-white/10">
              {dirty && <span className="mr-auto text-[12px] text-amber-700">Có thay đổi chưa lưu</span>}
              <Button type="button" variant="outline" disabled={busy} onClick={() => close(false)}>
                Hủy bỏ
              </Button>
              <Button type="submit" disabled={busy}>
                {busy ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Save className="mr-1.5 h-4 w-4" />}
                {editing ? 'Lưu thay đổi' : 'Thêm chứng nhận'}
              </Button>
            </SheetFooter>
          </form>
        </SheetContent>
      </Sheet>
      <ConfirmDialog
        open={discardAsk}
        onOpenChange={setDiscardAsk}
        title="Bỏ các thay đổi chưa lưu?"
        description="Những gì bạn vừa nhập trong biểu mẫu sẽ mất."
        confirmLabel="Bỏ thay đổi"
        cancelLabel="Tiếp tục sửa"
        onConfirm={() => {
          setDiscardAsk(false);
          onOpenChange(false);
        }}
      />
    </>
  );
}
