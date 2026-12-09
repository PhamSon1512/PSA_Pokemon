/** Đơn giao thẻ — detail sheet, create/edit form sheet, status dialog. */
import type { OpsActionResult } from './action-result';
import type { CustomerOption } from './ops-ui';
import type { getDeliveryAdmin } from '~/.server/services/delivery-admin.service';
import { useEffect, useMemo, useState } from 'react';
import { useFetcher } from 'react-router';
import { Copy, ImageOff, Loader2, Pencil, RefreshCw, Trash2, Truck, XCircle } from 'lucide-react';
import { toast } from 'sonner';
import { FieldError, FieldLabel, SelectBox } from '~/components/admin/kit';
import { Button } from '~/components/ui/button';
import { CurrencyInput } from '~/components/ui/currency-input';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '~/components/ui/dialog';
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from '~/components/ui/sheet';
import { StatusBadge } from '~/components/ui/status-badge';
import { DELIVERY_STATUS_META, RARITY_META } from '~/lib/mystery';
import { cn } from '~/lib/utils';
import { formatVnd } from '~/lib/wallet';
import { CustomerPicker, Field, fmtDateTime, inputCls, SheetSection, textareaCls } from './ops-ui';

export type DeliveryDetail = Awaited<ReturnType<typeof getDeliveryAdmin>>;
export const DELIVERY_STATUSES = ['PENDING', 'CONFIRMED', 'PACKING', 'SHIPPED', 'DELIVERED', 'CANCELLED'] as const;

export function CardThumb({ url, name, className }: { url?: string | null; name: string; className?: string }) {
  return url ? (
    <img
      src={url}
      alt={name}
      loading="lazy"
      className={cn('border-line h-12 w-9 shrink-0 rounded-md border object-cover', className)}
    />
  ) : (
    <span
      className={cn(
        'border-line grid h-12 w-9 shrink-0 place-items-center rounded-md border bg-gray-50 text-[#9aa1b3] dark:bg-white/5',
        className,
      )}
    >
      <ImageOff className="h-3.5 w-3.5" />
    </span>
  );
}

export function RarityTag({ rarity }: { rarity: string }) {
  const m = RARITY_META[rarity];
  return (
    <span className="text-[11px] font-semibold" style={{ color: m?.color }}>
      {m?.label ?? rarity}
    </span>
  );
}

/* ───────────── Detail ───────────── */

export function DeliveryDetailSheet({
  open,
  onOpenChange,
  detail,
  loading,
  onEdit,
  onStatus,
  onCancel,
  onDelete,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  detail: DeliveryDetail | null;
  loading: boolean;
  onEdit: () => void;
  onStatus: () => void;
  onCancel: () => void;
  onDelete: () => void;
}) {
  const d = detail;
  const meta = d ? DELIVERY_STATUS_META[d.status] : null;
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full gap-0 overflow-y-auto sm:max-w-xl">
        <SheetHeader className="border-line border-b px-5 py-4 dark:border-white/10">
          <SheetTitle className="flex flex-wrap items-center gap-2 font-mono text-[15px]">
            {d?.requestNo ?? 'Đơn giao thẻ'}
            {d && meta && <StatusBadge status={d.status} label={meta.label} tone={meta.tone} />}
          </SheetTitle>
          <SheetDescription>{d ? `Tạo lúc ${fmtDateTime(d.createdAt)}` : 'Đang tải chi tiết…'}</SheetDescription>
        </SheetHeader>
        {!d || loading ? (
          <div className="space-y-3 p-5" aria-busy="true">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-24 animate-pulse rounded-2xl bg-gray-100 dark:bg-white/5" />
            ))}
          </div>
        ) : (
          <div className="space-y-4 p-5">
            <SheetSection title="Khách hàng">
              <dl className="grid grid-cols-2 gap-3">
                <Field label="Họ tên">{d.userName}</Field>
                <Field label="Số dư ví">{formatVnd(d.walletBalance)}</Field>
                <Field label="Email">{d.userEmail}</Field>
                <Field label="Điện thoại">{d.userPhone}</Field>
              </dl>
            </SheetSection>
            <SheetSection
              title="Người nhận & địa chỉ"
              actions={
                <button
                  type="button"
                  onClick={onEdit}
                  className="text-vca-700 dark:text-gold-300 inline-flex cursor-pointer items-center gap-1 text-[12px] font-semibold hover:underline"
                >
                  <Pencil className="h-3.5 w-3.5" /> Sửa
                </button>
              }
            >
              <dl className="grid grid-cols-2 gap-3">
                <Field label="Người nhận">{d.recipientName}</Field>
                <Field label="Điện thoại">{d.recipientPhone}</Field>
                <Field label="Địa chỉ" className="col-span-2">
                  {[d.address, d.ward, d.district, d.province].filter(Boolean).join(', ')}
                </Field>
                {d.customerNote && (
                  <Field label="Khách ghi chú" className="col-span-2">
                    “{d.customerNote}”
                  </Field>
                )}
              </dl>
            </SheetSection>
            <SheetSection title="Vận chuyển">
              <dl className="grid grid-cols-2 gap-3">
                <Field label="Phí giao (đã trừ ví)">{formatVnd(d.shippingFee)}</Field>
                <Field label="Đơn vị vận chuyển">{d.carrier}</Field>
                <Field label="Mã vận đơn">
                  {d.trackingCode && (
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(d.trackingCode!);
                        toast.success('Đã sao chép mã vận đơn');
                      }}
                      className="inline-flex cursor-pointer items-center gap-1 font-mono font-semibold hover:underline"
                    >
                      {d.trackingCode} <Copy className="h-3 w-3" />
                    </button>
                  )}
                </Field>
                <Field label="Ghi chú nội bộ">{d.adminNote}</Field>
                {d.cancelledReason && (
                  <Field label="Lý do hủy" className="col-span-2">
                    <span className="text-red-600">{d.cancelledReason}</span>
                  </Field>
                )}
              </dl>
            </SheetSection>
            <SheetSection title={`Thẻ trong đơn (${d.items.length})`}>
              <ul className="divide-line divide-y dark:divide-white/5">
                {d.items.map((i) => (
                  <li key={i.id} className="flex items-center gap-3 py-2">
                    <CardThumb url={i.cardImageUrl} name={i.cardName} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13px] font-semibold">{i.cardName}</span>
                      <RarityTag rarity={i.cardRarity} />
                    </span>
                  </li>
                ))}
              </ul>
            </SheetSection>
            <SheetSection title="Lịch sử xử lý">
              <ol className="border-line relative space-y-3 border-l pl-4 dark:border-white/10">
                {d.timeline.map((t, idx) => (
                  <li key={idx} className="relative">
                    <span className="bg-vca-700 dark:bg-gold-400 absolute top-1.5 -left-[21px] h-2.5 w-2.5 rounded-full border-2 border-white dark:border-[#171c22]" />
                    <p className="text-text-main text-[13px] dark:text-white">{t.text}</p>
                    <p className="text-[11.5px] text-[#9aa1b3]">
                      {fmtDateTime(t.at)}
                      {t.by ? ` · ${t.by}` : ''}
                    </p>
                  </li>
                ))}
              </ol>
            </SheetSection>
          </div>
        )}
        {d && !loading && (
          <SheetFooter className="border-line bg-background sticky bottom-0 flex-row flex-wrap justify-between gap-2 border-t px-5 py-3 dark:border-white/10">
            <div className="flex gap-2">
              {d.status === 'CANCELLED' ? (
                <Button type="button" variant="outline" className="text-red-600" onClick={onDelete}>
                  <Trash2 className="mr-1.5 h-4 w-4" /> Xóa vĩnh viễn
                </Button>
              ) : (
                <Button type="button" variant="outline" className="text-red-600" onClick={onCancel}>
                  <XCircle className="mr-1.5 h-4 w-4" /> Hủy đơn
                </Button>
              )}
            </div>
            <div className="flex gap-2">
              <Button type="button" variant="outline" onClick={onEdit}>
                <Pencil className="mr-1.5 h-4 w-4" /> Sửa
              </Button>
              {d.status !== 'CANCELLED' && (
                <Button type="button" onClick={onStatus}>
                  <RefreshCw className="mr-1.5 h-4 w-4" /> Đổi trạng thái
                </Button>
              )}
            </div>
          </SheetFooter>
        )}
      </SheetContent>
    </Sheet>
  );
}

/* ───────────── Create / edit form ───────────── */

type FormValues = {
  recipientName: string;
  recipientPhone: string;
  address: string;
  ward: string;
  district: string;
  province: string;
  carrier: string;
  trackingCode: string;
  shippingFee: number | undefined;
  adminNote: string;
  status: string;
};

const blank: FormValues = {
  recipientName: '',
  recipientPhone: '',
  address: '',
  ward: '',
  district: '',
  province: '',
  carrier: '',
  trackingCode: '',
  shippingFee: 0,
  adminNote: '',
  status: 'CONFIRMED',
};

type DeliverableCard = { id: string; cardName: string; cardRarity: string; cardImageUrl: string | null };

export function DeliveryFormSheet({
  open,
  onOpenChange,
  editing,
  run,
  busy,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  /** null → create mode */
  editing: DeliveryDetail | null;
  run: (p: Record<string, unknown>) => Promise<OpsActionResult>;
  busy: boolean;
  onSaved: (id?: string) => void;
}) {
  const isEdit = Boolean(editing);
  const [v, setV] = useState<FormValues>(blank);
  const [customer, setCustomer] = useState<CustomerOption | null>(null);
  const [cardIds, setCardIds] = useState<Set<string>>(new Set());
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const cardsFetcher = useFetcher<{ cards: DeliverableCard[] }>();

  useEffect(() => {
    if (!open) return;
    setErrors({});
    setFormError(null);
    setCardIds(new Set());
    if (editing) {
      setCustomer(null);
      setV({
        recipientName: editing.recipientName,
        recipientPhone: editing.recipientPhone,
        address: editing.address,
        ward: editing.ward ?? '',
        district: editing.district ?? '',
        province: editing.province ?? '',
        carrier: editing.carrier ?? '',
        trackingCode: editing.trackingCode ?? '',
        shippingFee: editing.shippingFee,
        adminNote: editing.adminNote ?? '',
        status: editing.status,
      });
    } else {
      setCustomer(null);
      setV(blank);
    }
  }, [open, editing?.id]);

  useEffect(() => {
    if (customer && !isEdit) {
      cardsFetcher.load(`/admin/deliveries/lookup?type=cards&userId=${encodeURIComponent(customer.id)}`);
      setCardIds(new Set());
      setV((x) => ({
        ...x,
        recipientName: x.recipientName || customer.name,
        recipientPhone: x.recipientPhone || customer.phone,
        address: x.address || customer.address || '',
      }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [customer?.id]);

  const cards = cardsFetcher.data?.cards ?? [];
  const set = <K extends keyof FormValues>(k: K, val: FormValues[K]) => {
    setV((x) => ({ ...x, [k]: val }));
    if (errors[k]) setErrors((e) => ({ ...e, [k]: '' }));
  };

  const validate = () => {
    const e: Record<string, string> = {};
    if (!isEdit && !customer) e.userId = 'Chọn khách hàng';
    if (!isEdit && cardIds.size === 0) e.cardIds = 'Chọn ít nhất 1 thẻ để giao';
    if (!v.recipientName.trim()) e.recipientName = 'Nhập tên người nhận';
    if (!v.recipientPhone.trim()) e.recipientPhone = 'Nhập số điện thoại người nhận';
    else if (!/^[0-9+\s.-]{8,15}$/.test(v.recipientPhone.trim()))
      e.recipientPhone = 'Số điện thoại gồm 8–15 chữ số, ví dụ 0901234567';
    if (!v.address.trim()) e.address = 'Nhập địa chỉ nhận hàng (số nhà, đường)';
    if (v.shippingFee != null && v.shippingFee < 0) e.shippingFee = 'Phí giao không âm';
    if (!isEdit && v.status === 'SHIPPED' && !v.trackingCode.trim())
      e.trackingCode = 'Nhập mã vận đơn khi tạo đơn ở trạng thái "Đang giao"';
    return e;
  };

  const submit = async () => {
    const e = validate();
    setErrors(e);
    if (Object.keys(e).length) {
      setFormError(`Còn ${Object.keys(e).length} ô cần sửa`);
      document.getElementById(`dlf-${Object.keys(e)[0]}`)?.focus();
      return;
    }
    setFormError(null);
    const payload = {
      recipientName: v.recipientName,
      recipientPhone: v.recipientPhone,
      address: v.address,
      ward: v.ward,
      district: v.district,
      province: v.province,
      carrier: v.carrier,
      trackingCode: v.trackingCode,
      shippingFee: v.shippingFee ?? 0,
      adminNote: v.adminNote,
    };
    const res = isEdit
      ? await run({ intent: 'edit', id: editing!.id, ...payload })
      : await run({ intent: 'create', userId: customer!.id, cardIds: [...cardIds], status: v.status, ...payload });
    if (res.ok) {
      toast.success(res.message);
      onSaved(res.id);
    } else {
      setErrors(res.fieldErrors ?? {});
      setFormError(res.message);
    }
  };

  const allSelected = cards.length > 0 && cards.every((c) => cardIds.has(c.id));
  const feeHint = useMemo(() => {
    if (isEdit) return 'Đổi phí sẽ thu thêm hoặc hoàn lại phần chênh lệch vào ví khách';
    return customer
      ? `Trừ vào ví khách (số dư ${formatVnd(customer.walletBalance)}). Nhập 0 ₫ nếu shop chịu phí.`
      : 'Trừ vào ví khách. Nhập 0 ₫ nếu shop chịu phí.';
  }, [isEdit, customer]);

  return (
    <Sheet open={open} onOpenChange={(o) => !busy && onOpenChange(o)}>
      <SheetContent className="w-full gap-0 overflow-y-auto sm:max-w-xl">
        <SheetHeader className="border-line border-b px-5 py-4 dark:border-white/10">
          <SheetTitle>{isEdit ? `Sửa đơn ${editing!.requestNo}` : 'Tạo đơn giao thẻ'}</SheetTitle>
          <SheetDescription>
            {isEdit
              ? 'Cập nhật người nhận, địa chỉ và thông tin vận chuyển.'
              : 'Chọn khách và các thẻ trong bộ sưu tập của khách để gửi đi. Khách sẽ nhận được thông báo.'}
          </SheetDescription>
        </SheetHeader>
        <form
          className="space-y-4 p-5"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          {formError && (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-[13px] text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300"
            >
              {formError}
            </div>
          )}
          {!isEdit && (
            <>
              <div>
                <FieldLabel htmlFor="dlf-userId" required>
                  Khách hàng
                </FieldLabel>
                <CustomerPicker
                  id="dlf-userId"
                  value={customer}
                  onChange={(c) => {
                    setCustomer(c);
                    setErrors((e) => ({ ...e, userId: '' }));
                  }}
                  invalid={!!errors.userId}
                />
                <FieldError>{errors.userId}</FieldError>
              </div>
              <div>
                <FieldLabel required hint={customer ? `${cardIds.size}/${cards.length} thẻ đã chọn` : undefined}>
                  Thẻ cần giao
                </FieldLabel>
                <div
                  id="dlf-cardIds"
                  tabIndex={-1}
                  className={cn('border-line rounded-xl border dark:border-white/10', errors.cardIds && 'border-red-400')}
                >
                  {!customer ? (
                    <p className="px-3 py-4 text-[12.5px] text-[#7a8196]">Chọn khách hàng trước để xem các thẻ trong bộ sưu tập.</p>
                  ) : cardsFetcher.state !== 'idle' ? (
                    <p className="flex items-center gap-2 px-3 py-4 text-[12.5px] text-[#7a8196]">
                      <Loader2 className="h-4 w-4 animate-spin" /> Đang tải bộ sưu tập…
                    </p>
                  ) : cards.length === 0 ? (
                    <p className="px-3 py-4 text-[12.5px] text-[#7a8196]">
                      Khách này không còn thẻ nào chưa giao (tất cả đã nằm trong đơn khác hoặc đã nhận).
                    </p>
                  ) : (
                    <>
                      <label className="border-line flex cursor-pointer items-center gap-2 border-b px-3 py-2 text-[12.5px] font-semibold dark:border-white/10">
                        <SelectBox
                          checked={allSelected}
                          indeterminate={cardIds.size > 0}
                          onChange={() => {
                            setCardIds(allSelected ? new Set() : new Set(cards.map((c) => c.id)));
                            setErrors((e) => ({ ...e, cardIds: '' }));
                          }}
                          label="Chọn tất cả thẻ"
                        />
                        Chọn tất cả ({cards.length})
                      </label>
                      <ul className="divide-line max-h-64 divide-y overflow-y-auto dark:divide-white/5">
                        {cards.map((c) => (
                          <li key={c.id}>
                            <label className="hover:bg-vca-50/60 flex cursor-pointer items-center gap-3 px-3 py-2 dark:hover:bg-white/5">
                              <SelectBox
                                checked={cardIds.has(c.id)}
                                onChange={() => {
                                  setCardIds((prev) => {
                                    const n = new Set(prev);
                                    if (n.has(c.id)) n.delete(c.id);
                                    else n.add(c.id);
                                    return n;
                                  });
                                  setErrors((e) => ({ ...e, cardIds: '' }));
                                }}
                                label={`Chọn thẻ ${c.cardName}`}
                              />
                              <CardThumb url={c.cardImageUrl} name={c.cardName} className="h-10 w-7" />
                              <span className="min-w-0 flex-1">
                                <span className="block truncate text-[13px] font-medium">{c.cardName}</span>
                                <RarityTag rarity={c.cardRarity} />
                              </span>
                            </label>
                          </li>
                        ))}
                      </ul>
                    </>
                  )}
                </div>
                <FieldError>{errors.cardIds}</FieldError>
              </div>
            </>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <FieldLabel htmlFor="dlf-recipientName" required>
                Tên người nhận
              </FieldLabel>
              <input
                id="dlf-recipientName"
                className={inputCls}
                value={v.recipientName}
                autoComplete="name"
                aria-invalid={!!errors.recipientName}
                onChange={(e) => set('recipientName', e.target.value)}
              />
              <FieldError>{errors.recipientName}</FieldError>
            </div>
            <div>
              <FieldLabel htmlFor="dlf-recipientPhone" required>
                Số điện thoại
              </FieldLabel>
              <input
                id="dlf-recipientPhone"
                className={inputCls}
                inputMode="tel"
                autoComplete="tel"
                value={v.recipientPhone}
                aria-invalid={!!errors.recipientPhone}
                onChange={(e) => set('recipientPhone', e.target.value)}
              />
              <FieldError>{errors.recipientPhone}</FieldError>
            </div>
          </div>
          <div>
            <FieldLabel htmlFor="dlf-address" required>
              Địa chỉ (số nhà, đường)
            </FieldLabel>
            <input
              id="dlf-address"
              className={inputCls}
              autoComplete="street-address"
              value={v.address}
              aria-invalid={!!errors.address}
              onChange={(e) => set('address', e.target.value)}
            />
            <FieldError>{errors.address}</FieldError>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <FieldLabel htmlFor="dlf-ward">Phường / xã</FieldLabel>
              <input id="dlf-ward" className={inputCls} value={v.ward} onChange={(e) => set('ward', e.target.value)} />
            </div>
            <div>
              <FieldLabel htmlFor="dlf-district">Quận / huyện</FieldLabel>
              <input id="dlf-district" className={inputCls} value={v.district} onChange={(e) => set('district', e.target.value)} />
            </div>
            <div>
              <FieldLabel htmlFor="dlf-province">Tỉnh / thành</FieldLabel>
              <input id="dlf-province" className={inputCls} value={v.province} onChange={(e) => set('province', e.target.value)} />
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <FieldLabel htmlFor="dlf-carrier">Đơn vị vận chuyển</FieldLabel>
              <input
                id="dlf-carrier"
                className={inputCls}
                placeholder="GHN, GHTK, Viettel Post…"
                value={v.carrier}
                onChange={(e) => set('carrier', e.target.value)}
              />
            </div>
            <div>
              <FieldLabel htmlFor="dlf-trackingCode">Mã vận đơn</FieldLabel>
              <input
                id="dlf-trackingCode"
                className={inputCls}
                value={v.trackingCode}
                aria-invalid={!!errors.trackingCode}
                onChange={(e) => set('trackingCode', e.target.value)}
              />
              <FieldError>{errors.trackingCode}</FieldError>
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <FieldLabel htmlFor="dlf-shippingFee">Phí giao</FieldLabel>
              <CurrencyInput
                id="dlf-shippingFee"
                value={v.shippingFee}
                onChange={(n) => set('shippingFee', n ?? 0)}
                aria-invalid={!!errors.shippingFee}
                disabled={editing?.status === 'CANCELLED'}
              />
              {errors.shippingFee ? (
                <FieldError>{errors.shippingFee}</FieldError>
              ) : (
                <p className="mt-1 text-[11.5px] text-[#7a8196]">
                  {editing?.status === 'CANCELLED' ? 'Đơn đã hủy, phí đã hoàn nên không đổi được' : feeHint}
                </p>
              )}
            </div>
            {!isEdit && (
              <div>
                <FieldLabel htmlFor="dlf-status" required>
                  Trạng thái ban đầu
                </FieldLabel>
                <select
                  id="dlf-status"
                  className={cn(inputCls, 'cursor-pointer')}
                  value={v.status}
                  onChange={(e) => set('status', e.target.value)}
                >
                  {DELIVERY_STATUSES.filter((s) => s !== 'CANCELLED').map((s) => (
                    <option key={s} value={s}>
                      {DELIVERY_STATUS_META[s].label}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
          <div>
            <FieldLabel htmlFor="dlf-adminNote" hint="(chỉ quản trị thấy)">
              Ghi chú nội bộ
            </FieldLabel>
            <textarea
              id="dlf-adminNote"
              rows={2}
              className={textareaCls}
              value={v.adminNote}
              maxLength={500}
              onChange={(e) => set('adminNote', e.target.value)}
            />
          </div>
          <SheetFooter className="flex-row justify-end gap-2 px-0 pb-0">
            <Button type="button" variant="outline" disabled={busy} onClick={() => onOpenChange(false)}>
              Hủy bỏ
            </Button>
            <Button type="submit" disabled={busy}>
              {busy ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Truck className="mr-1.5 h-4 w-4" />}
              {isEdit ? 'Lưu thay đổi' : 'Tạo đơn giao'}
            </Button>
          </SheetFooter>
        </form>
      </SheetContent>
    </Sheet>
  );
}

/* ───────────── Status dialog (single or bulk) ───────────── */

export function DeliveryStatusDialog({
  open,
  onOpenChange,
  title,
  description,
  currentStatus,
  currentTracking,
  allowCancel,
  busy,
  onSubmit,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  title: string;
  description: string;
  /** Single edit: the current status (excluded from choices). */
  currentStatus?: string;
  currentTracking?: string | null;
  allowCancel: boolean;
  busy: boolean;
  onSubmit: (v: {
    status: string;
    trackingCode: string;
    carrier: string;
    reason: string;
  }) => Promise<Record<string, string> | void>;
}) {
  const [status, setStatus] = useState('');
  const [trackingCode, setTracking] = useState('');
  const [carrier, setCarrier] = useState('');
  const [reason, setReason] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  useEffect(() => {
    if (open) {
      setStatus('');
      setTracking(currentTracking ?? '');
      setCarrier('');
      setReason('');
      setErrors({});
    }
  }, [open, currentTracking]);
  const choices = DELIVERY_STATUSES.filter((s) => s !== currentStatus && (allowCancel || s !== 'CANCELLED'));

  const submit = async () => {
    const e: Record<string, string> = {};
    if (!status) e.status = 'Chọn trạng thái mới';
    if (status === 'SHIPPED' && currentStatus && !trackingCode.trim()) e.trackingCode = 'Nhập mã vận đơn để khách tra cứu';
    if (status === 'CANCELLED' && reason.trim().length < 3) e.reason = 'Nhập lý do hủy (khách sẽ thấy lý do này)';
    setErrors(e);
    if (Object.keys(e).length) return;
    const res = await onSubmit({ status, trackingCode, carrier, reason });
    if (res) setErrors(res);
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !busy && onOpenChange(o)}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div>
            <FieldLabel required>Trạng thái mới</FieldLabel>
            <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Trạng thái mới">
              {choices.map((s) => (
                <button
                  key={s}
                  type="button"
                  role="radio"
                  aria-checked={status === s}
                  onClick={() => {
                    setStatus(s);
                    setErrors({});
                  }}
                  className={cn(
                    'cursor-pointer rounded-xl border px-3 py-2 text-left text-[13px] font-medium transition',
                    status === s
                      ? 'border-vca-600 bg-vca-50 text-vca-900 dark:border-gold-400 dark:bg-white/10 dark:text-white'
                      : 'border-line hover:border-vca-500/50 dark:border-white/10',
                    s === 'CANCELLED' && 'text-red-600',
                  )}
                >
                  {DELIVERY_STATUS_META[s].label}
                </button>
              ))}
            </div>
            <FieldError>{errors.status}</FieldError>
          </div>
          {currentStatus && (status === 'SHIPPED' || status === 'PACKING') && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <FieldLabel htmlFor="dls-carrier">Đơn vị vận chuyển</FieldLabel>
                <input
                  id="dls-carrier"
                  className={inputCls}
                  placeholder="GHN, GHTK…"
                  value={carrier}
                  onChange={(e) => setCarrier(e.target.value)}
                />
              </div>
              <div>
                <FieldLabel htmlFor="dls-track" required={status === 'SHIPPED' && !!currentStatus}>
                  Mã vận đơn
                </FieldLabel>
                <input
                  id="dls-track"
                  className={inputCls}
                  value={trackingCode}
                  aria-invalid={!!errors.trackingCode}
                  onChange={(e) => setTracking(e.target.value)}
                />
                <FieldError>{errors.trackingCode}</FieldError>
              </div>
            </div>
          )}
          {!currentStatus && status === 'SHIPPED' && (
            <p className="text-[12px] text-[#7a8196]">
              Mỗi đơn cần mã vận đơn riêng: đơn nào chưa có mã sẽ bị bỏ qua và báo lại cho bạn.
            </p>
          )}
          {status === 'CANCELLED' && (
            <div>
              <FieldLabel htmlFor="dls-reason" required>
                Lý do hủy
              </FieldLabel>
              <textarea
                id="dls-reason"
                rows={2}
                className={textareaCls}
                value={reason}
                aria-invalid={!!errors.reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="VD: Khách yêu cầu hủy qua điện thoại"
              />
              <FieldError>{errors.reason}</FieldError>
              <p className="mt-1 text-[11.5px] text-[#7a8196]">Thẻ sẽ trở lại bộ sưu tập của khách và phí giao được hoàn vào ví.</p>
            </div>
          )}
          {status === 'DELIVERED' && (
            <p className="rounded-xl bg-emerald-50 px-3 py-2 text-[12.5px] text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-300">
              Thẻ trong đơn sẽ được đánh dấu "Đã nhận" trong bộ sưu tập của khách.
            </p>
          )}
        </div>
        <DialogFooter className="gap-2">
          <Button type="button" variant="outline" disabled={busy} onClick={() => onOpenChange(false)}>
            Đóng
          </Button>
          <Button type="button" variant={status === 'CANCELLED' ? 'destructive' : 'default'} disabled={busy} onClick={submit}>
            {busy && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}
            {status === 'CANCELLED' ? 'Hủy đơn & hoàn phí' : 'Lưu trạng thái'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
