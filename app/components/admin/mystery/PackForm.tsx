import type { IsoRange } from '~/components/admin/kit';
import type { TierDraft } from '~/components/admin/mystery/TierEditor';
import type { PriceTier } from '~/lib/mystery';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, Loader2 } from 'lucide-react';
import { CountedTextarea, DateRangeField, FieldError, FieldLabel, ImageDropzone } from '~/components/admin/kit';
import { newTierKey, TierEditor } from '~/components/admin/mystery/TierEditor';
import { Button } from '~/components/ui/button';
import { ConfirmDialog } from '~/components/ui/confirm-dialog';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '~/components/ui/dialog';
import { Input } from '~/components/ui/input';
import { validateTiers } from '~/lib/mystery';
import { cn } from '~/lib/utils';

export const PACK_DESCRIPTION_MAX = 500;
export const PACK_LABEL_MAX = 40;

export interface PackFormValues {
  name: string;
  label: string;
  description: string;
  coverImageUrl: string | null;
  totalStock: number | undefined;
  window: IsoRange;
  tiers: TierDraft[];
}

export interface PackPayload {
  name: string;
  label: string | null;
  description: string | null;
  coverImageUrl: string | null;
  totalStock: number;
  priceTiers: PriceTier[];
  startsAt: string | null;
  endsAt: string | null;
}

export const emptyPackValues = (): PackFormValues => ({
  name: '',
  label: '',
  description: '',
  coverImageUrl: null,
  totalStock: 100,
  window: { from: null, to: null },
  tiers: [
    { key: newTierKey(), pulls: 1, price: 50_000 },
    { key: newTierKey(), pulls: 5, price: 240_000 },
    { key: newTierKey(), pulls: 10, price: 450_000 },
  ],
});

const iso = (d: unknown) => (d ? new Date(d as string).toISOString() : null);

/** Form values from a stored pack (tiers already normalised by the server). */
export function packToValues(
  pack: {
    name: string;
    label: string | null;
    description: string | null;
    coverImageUrl: string | null;
    totalStock: number;
    startsAt: unknown;
    endsAt: unknown;
  },
  tiers: PriceTier[],
): PackFormValues {
  return {
    name: pack.name,
    label: pack.label ?? '',
    description: pack.description ?? '',
    coverImageUrl: pack.coverImageUrl,
    totalStock: pack.totalStock,
    window: { from: iso(pack.startsAt), to: iso(pack.endsAt) },
    tiers: tiers.map((t) => ({ key: newTierKey(), pulls: t.pulls, price: t.price })),
  };
}

type FieldKey = 'name' | 'label' | 'description' | 'totalStock' | 'window' | 'tiers';

function validate(v: PackFormValues, openedCount: number) {
  const errors: Partial<Record<FieldKey, string>> = {};
  if (v.name.trim().length < 2) errors.name = 'Nhập tên túi, tối thiểu 2 ký tự';
  else if (v.name.trim().length > 150) errors.name = 'Tên tối đa 150 ký tự';
  if (v.label.length > PACK_LABEL_MAX) errors.label = `Nhãn tối đa ${PACK_LABEL_MAX} ký tự`;
  if (v.description.length > PACK_DESCRIPTION_MAX) errors.description = `Mô tả tối đa ${PACK_DESCRIPTION_MAX} ký tự`;
  if (v.totalStock == null || !Number.isInteger(v.totalStock) || v.totalStock < 0)
    errors.totalStock = 'Nhập tổng số lượt bán, ví dụ 500';
  else if (v.totalStock < openedCount)
    errors.totalStock = `Không nhỏ hơn số lượt khách đã mở (${openedCount.toLocaleString('vi-VN')})`;
  if (v.window.from && !v.window.to) errors.window = 'Chọn thêm ngày kết thúc, hoặc xoá để bán không thời hạn';
  const tiers = validateTiers(v.tiers.map((t) => ({ pulls: t.pulls ?? NaN, price: t.price ?? NaN })));
  if (!tiers.ok) errors.tiers = tiers.formError ?? 'Kiểm tra lại các gói giá';
  return { errors, tiers };
}

const LABELS: Record<FieldKey, string> = {
  name: 'Tên túi mù',
  label: 'Nhãn đợt',
  description: 'Mô tả',
  totalStock: 'Tổng lượt bán',
  window: 'Thời gian bán',
  tiers: 'Gói giá',
};
const FIELD_ID: Record<FieldKey, string> = {
  name: 'pk-name',
  label: 'pk-label',
  description: 'pk-desc',
  totalStock: 'pk-stock',
  window: 'pk-window',
  tiers: 'pk-tiers',
};

interface PackFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode: 'create' | 'edit';
  initial: PackFormValues;
  openedCount?: number;
  /** Throw an Error with a user-facing message to keep the dialog open and show it. */
  onSubmit: (payload: PackPayload) => Promise<void>;
}

/**
 * Create / edit a mystery pack. Two columns on desktop: info on the left, cover image + price tiers on the right.
 * Validation: on blur and on submit; errors at the field + a summary on submit. Server errors stay inside the dialog.
 */
export function PackFormDialog({ open, onOpenChange, mode, initial, openedCount = 0, onSubmit }: PackFormDialogProps) {
  const [values, setValues] = useState<PackFormValues>(initial);
  const [touched, setTouched] = useState<Partial<Record<FieldKey, boolean>>>({});
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [discardOpen, setDiscardOpen] = useState(false);
  const summaryRef = useRef<HTMLDivElement>(null);
  const initialJson = useRef(JSON.stringify(initial));

  useEffect(() => {
    if (!open) return;
    setValues(initial);
    initialJson.current = JSON.stringify(initial);
    setTouched({});
    setSubmitted(false);
    setServerError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const { errors, tiers } = useMemo(() => validate(values, openedCount), [values, openedCount]);
  const show = (k: FieldKey) => (submitted || touched[k] ? errors[k] : undefined);
  const dirty = JSON.stringify(values) !== initialJson.current;
  const set = <K extends keyof PackFormValues>(k: K, v: PackFormValues[K]) => setValues((s) => ({ ...s, [k]: v }));
  const blur = (k: FieldKey) => () => setTouched((t) => ({ ...t, [k]: true }));
  const errorKeys = (Object.keys(errors) as FieldKey[]).filter((k) => errors[k]);

  const requestClose = (next: boolean) => {
    if (next) return onOpenChange(true);
    if (busy) return;
    if (dirty) setDiscardOpen(true);
    else onOpenChange(false);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
    setServerError(null);
    if (errorKeys.length) {
      requestAnimationFrame(() => summaryRef.current?.focus());
      return;
    }
    setBusy(true);
    try {
      await onSubmit({
        name: values.name.trim(),
        label: values.label.trim() || null,
        description: values.description.trim() || null,
        coverImageUrl: values.coverImageUrl || null,
        totalStock: values.totalStock!,
        priceTiers: tiers.tiers,
        startsAt: values.window.from,
        endsAt: values.window.to,
      });
      initialJson.current = JSON.stringify(values);
    } catch (err: any) {
      setServerError(err?.message || 'Chưa lưu được, bạn thử lại nhé');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Dialog open={open} onOpenChange={requestClose}>
        <DialogContent
          className="flex max-h-[94vh] flex-col gap-0 p-0 sm:max-w-5xl"
          onInteractOutside={(e) => e.preventDefault()}
          onEscapeKeyDown={(e) => {
            if (busy) e.preventDefault();
          }}
        >
          <DialogHeader className="border-line border-b px-6 py-4 dark:border-white/10">
            <DialogTitle className="text-[17px] font-bold">
              {mode === 'create' ? 'Tạo đợt túi mù' : 'Sửa thông tin túi mù'}
            </DialogTitle>
            <DialogDescription>
              {mode === 'create'
                ? 'Túi được lưu ở dạng bản nháp. Sau khi tạo, bạn thêm thẻ và chỉnh tỷ lệ rồi mới mở bán.'
                : 'Thay đổi áp dụng ngay cho khách nếu túi đang bán.'}
            </DialogDescription>
          </DialogHeader>

          <form id="pack-form" onSubmit={submit} noValidate className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
            {submitted && errorKeys.length > 0 && (
              <div
                ref={summaryRef}
                tabIndex={-1}
                role="alert"
                className="mb-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-[13px] text-red-700 outline-none dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300"
              >
                <p className="font-semibold">Còn {errorKeys.length} mục cần sửa:</p>
                <ul className="mt-1 list-disc pl-5">
                  {errorKeys.map((k) => (
                    <li key={k}>
                      <a
                        href={`#${FIELD_ID[k]}`}
                        className="underline-offset-2 hover:underline"
                        onClick={(ev) => {
                          ev.preventDefault();
                          const el = document.getElementById(FIELD_ID[k]);
                          el?.scrollIntoView({ block: 'center' });
                          const target = (el?.querySelector('input,button,textarea') as HTMLElement | null) ?? el;
                          target?.focus();
                        }}
                      >
                        {LABELS[k]}: {errors[k]}
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {serverError && (
              <div
                role="alert"
                className="mb-5 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-[13px] text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  {serverError}. Thông tin bạn nhập vẫn được giữ, bấm “{mode === 'create' ? 'Tạo túi mù' : 'Lưu thay đổi'}” để thử
                  lại.
                </span>
              </div>
            )}

            <div className="grid grid-cols-1 gap-x-8 gap-y-5 md:grid-cols-2">
              {/* ── Left: information ── */}
              <div className="space-y-5">
                <h3 className="text-[12px] font-bold tracking-wide text-[#7a8196] uppercase">Thông tin đợt bán</h3>
                <div>
                  <FieldLabel htmlFor="pk-name" required count={values.name.length} max={150}>
                    Tên túi mù
                  </FieldLabel>
                  <Input
                    id="pk-name"
                    autoFocus
                    autoComplete="off"
                    maxLength={150}
                    placeholder="VD: Combo Giáng Sinh 2026"
                    value={values.name}
                    onChange={(e) => set('name', e.target.value)}
                    onBlur={blur('name')}
                    aria-invalid={Boolean(show('name')) || undefined}
                    aria-describedby={show('name') ? 'pk-name-err' : undefined}
                  />
                  <div id="pk-name-err">
                    <FieldError>{show('name')}</FieldError>
                  </div>
                </div>

                <div>
                  <FieldLabel htmlFor="pk-label" hint="(tuỳ chọn)" count={values.label.length} max={PACK_LABEL_MAX}>
                    Nhãn đợt
                  </FieldLabel>
                  <Input
                    id="pk-label"
                    autoComplete="off"
                    maxLength={PACK_LABEL_MAX}
                    placeholder="VD: WINTER EDITION"
                    value={values.label}
                    onChange={(e) => set('label', e.target.value.toUpperCase())}
                    onBlur={blur('label')}
                    className="font-semibold tracking-wider uppercase"
                    aria-describedby="pk-label-help"
                  />
                  <p id="pk-label-help" className="mt-1 text-[12px] text-[#7a8196]">
                    Dòng chữ nhỏ trên tên túi ở trang chủ. Tự viết hoa.
                  </p>
                  <FieldError>{show('label')}</FieldError>
                </div>

                <div>
                  <FieldLabel htmlFor="pk-desc" hint="(tuỳ chọn)">
                    Mô tả
                  </FieldLabel>
                  <CountedTextarea
                    id="pk-desc"
                    rows={4}
                    max={PACK_DESCRIPTION_MAX}
                    placeholder="Túi có gì đặc biệt, lá hiếm nhất là gì…"
                    value={values.description}
                    onChange={(v) => set('description', v)}
                    invalid={Boolean(show('description'))}
                  />
                  <FieldError>{show('description')}</FieldError>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <FieldLabel htmlFor="pk-stock" required>
                      Tổng lượt bán
                    </FieldLabel>
                    <div className="relative">
                      <Input
                        id="pk-stock"
                        inputMode="numeric"
                        autoComplete="off"
                        value={values.totalStock ?? ''}
                        onChange={(e) => {
                          const raw = e.target.value.replace(/\D/g, '');
                          set('totalStock', raw === '' ? undefined : Number(raw));
                        }}
                        onBlur={blur('totalStock')}
                        className="pr-12 text-right tabular-nums"
                        aria-invalid={Boolean(show('totalStock')) || undefined}
                        aria-describedby="pk-stock-help"
                      />
                      <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-xs text-[#9aa1b3]">
                        lượt
                      </span>
                    </div>
                    <p id="pk-stock-help" className="mt-1 text-[12px] text-[#7a8196]">
                      {openedCount > 0
                        ? `Khách đã mở ${openedCount.toLocaleString('vi-VN')} lượt`
                        : 'Hết số lượt này thì túi tự ngừng bán'}
                    </p>
                    <FieldError>{show('totalStock')}</FieldError>
                  </div>
                  <div id="pk-window">
                    <FieldLabel htmlFor="pk-window-btn" hint="(tuỳ chọn)">
                      Thời gian bán
                    </FieldLabel>
                    <DateRangeField
                      id="pk-window-btn"
                      value={values.window}
                      onChange={(v) => {
                        set('window', v);
                        setTouched((t) => ({ ...t, window: Boolean(v.to) || !v.from ? true : t.window }));
                      }}
                      placeholder="Bán không thời hạn"
                      disablePast={mode === 'create'}
                      invalid={Boolean(show('window'))}
                    />
                    <p className="mt-1 text-[12px] text-[#7a8196]">Bấm ngày bắt đầu, rồi ngày kết thúc</p>
                    <FieldError>{show('window')}</FieldError>
                  </div>
                </div>
              </div>

              {/* ── Right: image + pricing ── */}
              <div className="space-y-5">
                <h3 className="text-[12px] font-bold tracking-wide text-[#7a8196] uppercase">Ảnh & giá bán</h3>
                <div>
                  <FieldLabel htmlFor="pk-cover" hint="(tuỳ chọn)">
                    Ảnh bìa túi
                  </FieldLabel>
                  <ImageDropzone
                    id="pk-cover"
                    value={values.coverImageUrl}
                    onChange={(url) => set('coverImageUrl', url)}
                    aspect="aspect-[16/9]"
                  />
                </div>
                <div id="pk-tiers">
                  <FieldLabel required hint="mỗi gói là một nút mở trên trang khách">
                    Gói giá
                  </FieldLabel>
                  <TierEditor
                    rows={values.tiers}
                    onChange={(rows) => {
                      set('tiers', rows);
                      setTouched((t) => ({ ...t, tiers: true }));
                    }}
                    validation={tiers}
                    showErrors={submitted || Boolean(touched.tiers)}
                  />
                  <p className="mt-1.5 text-[12px] text-[#7a8196]">
                    Mỗi lần mở tối đa{' '}
                    <b className="text-text-main">
                      {Math.max(0, ...values.tiers.map((t) => (Number.isInteger(t.pulls) ? t.pulls! : 0)))} lượt
                    </b>{' '}
                    (theo gói lớn nhất).
                  </p>
                </div>
              </div>
            </div>
          </form>

          <DialogFooter className="border-line flex-col-reverse gap-2 border-t px-6 py-3.5 sm:flex-row sm:items-center dark:border-white/10">
            <span className={cn('mr-auto hidden text-[12px] text-[#7a8196] sm:inline', !dirty && 'invisible')}>
              Có thay đổi chưa lưu
            </span>
            <Button type="button" variant="outline" className="rounded-xl" disabled={busy} onClick={() => requestClose(false)}>
              Huỷ
            </Button>
            <Button type="submit" form="pack-form" disabled={busy} className="rounded-xl font-bold">
              {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {mode === 'create' ? 'Tạo túi mù' : 'Lưu thay đổi'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={discardOpen}
        onOpenChange={setDiscardOpen}
        title="Bỏ các thay đổi chưa lưu?"
        description="Những gì bạn vừa nhập trong biểu mẫu sẽ mất."
        confirmLabel="Bỏ thay đổi"
        cancelLabel="Tiếp tục sửa"
        onConfirm={() => {
          setDiscardOpen(false);
          onOpenChange(false);
        }}
      />
    </>
  );
}
