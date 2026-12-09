import type { SubmissionDraft, SubmissionItemDraft } from './grading-status';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useFetcher, useNavigate } from 'react-router';
import { AlertCircle, ArrowLeft, Loader2, Lock, Plus, Save, Search, Trash2, UserRound } from 'lucide-react';
import { toast } from 'sonner';
import { useUnsavedGuard } from '~/components/admin/blog/unsaved-guard';
import { FieldError, FieldLabel, Panel, useDebounced } from '~/components/admin/kit';
import { Button } from '~/components/ui/button';
import { CurrencyInput } from '~/components/ui/currency-input';
import { cn } from '~/lib/utils';
import { CARD_LANGUAGES, gradingStatusLabel, MAX_ITEMS, SERVICE_LEVELS, validateSubmissionDraft } from './grading-status';

export type CustomerOption = {
  id: string;
  name: string | null;
  fullName: string | null;
  email: string;
  phone: string | null;
  detailedAddress?: string | null;
};

export type SubmissionActionResult = { ok: boolean; id?: string; message?: string; errors?: Record<string, string> };

type FormItem = SubmissionItemDraft & { key: string; locked?: boolean };

const fieldCls =
  'h-10 w-full rounded-xl border border-line bg-white px-3 text-[13.5px] text-text-main outline-none transition placeholder:text-[#9aa1b3] focus:border-vca-500/50 focus:ring-4 focus:ring-vca-500/10 aria-[invalid=true]:border-red-400 dark:bg-white/[0.03]';

const customerName = (c: CustomerOption) => c.fullName || c.name || c.email;
let keySeq = 0;
const newKey = () => `n${++keySeq}`;
const emptyItem = (): FormItem => ({
  key: newKey(),
  cardName: '',
  setName: '',
  cardNumber: '',
  language: 'Japanese',
  year: '',
  rarity: '',
  conditionNotes: '',
});

const INITIAL_STATUSES = ['SUBMITTED', 'AWAITING_CARDS', 'RECEIVED', 'DRAFT'] as const;

/* ───────────── Customer picker ───────────── */

function CustomerPicker({
  value,
  onPick,
  invalid,
}: {
  value: CustomerOption | null;
  onPick: (c: CustomerOption | null) => void;
  invalid?: boolean;
}) {
  const fetcher = useFetcher<{ customers?: CustomerOption[] }>();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const debounced = useDebounced(q, 300);
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    fetcher.load(`/admin/grading/new?customers=${encodeURIComponent(debounced.trim())}`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debounced, open]);

  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (!boxRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, []);

  if (value) {
    return (
      <div className="border-line flex items-center gap-3 rounded-xl border bg-[#fafbfd] px-3 py-2.5 dark:bg-white/[0.02]">
        <span className="bg-vca-50 text-vca-700 dark:text-gold-300 grid h-9 w-9 shrink-0 place-items-center rounded-full dark:bg-white/10">
          <UserRound className="h-4 w-4" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-text-main truncate text-[13.5px] font-semibold">{customerName(value)}</p>
          <p className="truncate text-[12px] text-[#7a8196]">
            {value.email}
            {value.phone ? ` · ${value.phone}` : ''}
          </p>
        </div>
        <Button type="button" variant="outline" size="sm" onClick={() => onPick(null)} className="rounded-lg">
          Đổi khách
        </Button>
      </div>
    );
  }

  const results = fetcher.data?.customers ?? [];
  const loading = fetcher.state !== 'idle';
  return (
    <div ref={boxRef} className="relative">
      <label className="relative flex items-center">
        <span className="sr-only">Tìm khách hàng</span>
        <Search className="pointer-events-none absolute left-3 h-4 w-4 text-[#8a91a5]" />
        <input
          id="gr-userId"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={(e) => e.key === 'Escape' && setOpen(false)}
          placeholder="Gõ tên, email hoặc số điện thoại của khách"
          aria-invalid={invalid}
          aria-expanded={open}
          aria-controls="gr-customer-list"
          role="combobox"
          autoComplete="off"
          className={cn(fieldCls, 'pl-9')}
        />
        {loading && <Loader2 className="absolute right-3 h-4 w-4 animate-spin text-[#8a91a5]" />}
      </label>
      {open && (
        <ul
          id="gr-customer-list"
          role="listbox"
          className="border-line absolute z-30 mt-1 max-h-72 w-full overflow-auto rounded-xl border bg-white p-1 shadow-lg dark:bg-[#1d232b]"
        >
          {results.length === 0 ? (
            <li className="px-3 py-3 text-[13px] text-[#7a8196]">
              {loading ? 'Đang tìm…' : 'Không tìm thấy khách hàng nào. Khách cần có tài khoản trên website.'}
            </li>
          ) : (
            results.map((c) => (
              <li key={c.id} role="option" aria-selected={false}>
                <button
                  type="button"
                  onClick={() => {
                    onPick(c);
                    setOpen(false);
                    setQ('');
                  }}
                  className="hover:bg-vca-50 flex w-full cursor-pointer flex-col items-start rounded-lg px-3 py-2 text-left dark:hover:bg-white/5"
                >
                  <span className="text-text-main text-[13.5px] font-semibold">{customerName(c)}</span>
                  <span className="text-[12px] text-[#7a8196]">
                    {c.email}
                    {c.phone ? ` · ${c.phone}` : ''}
                  </span>
                </button>
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  );
}

/* ───────────── Form ───────────── */

const FIELD_NAMES: Record<string, string> = {
  userId: 'Khách hàng',
  contactName: 'Người liên hệ',
  contactPhone: 'Số điện thoại',
  contactEmail: 'Email',
  shippingAddress: 'Địa chỉ gửi trả',
  serviceFee: 'Phí thẩm định',
  items: 'Danh sách thẻ',
  form: 'Hồ sơ',
};
function errorName(k: string) {
  const m = /^items\.(\d+)\.(\w+)$/.exec(k);
  if (m) return `Thẻ ${Number(m[1]) + 1} — ${m[2] === 'cardName' ? 'tên thẻ' : 'bộ (set)'}`;
  return FIELD_NAMES[k] ?? k;
}

export function SubmissionForm({
  mode,
  initial,
  initialCustomer,
  lockedItemIds = [],
  submissionNo,
  cancelTo,
}: {
  mode: 'create' | 'edit';
  initial: SubmissionDraft;
  initialCustomer: CustomerOption | null;
  lockedItemIds?: string[];
  submissionNo?: string;
  cancelTo: string;
}) {
  const navigate = useNavigate();
  const fetcher = useFetcher<SubmissionActionResult>();
  const [customer, setCustomer] = useState<CustomerOption | null>(initialCustomer);
  const [d, setD] = useState<Omit<SubmissionDraft, 'items'>>(() => {
    const { items: _i, ...rest } = initial;
    return rest;
  });
  const [items, setItems] = useState<FormItem[]>(() =>
    initial.items.length
      ? initial.items.map((it) => ({ ...it, key: it.id ?? newKey(), locked: !!it.id && lockedItemIds.includes(it.id) }))
      : [emptyItem()],
  );
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [submitted, setSubmitted] = useState(false);
  const [serverErrors, setServerErrors] = useState<Record<string, string>>({});
  const summaryRef = useRef<HTMLDivElement>(null);

  const draft: SubmissionDraft = useMemo(() => ({ ...d, items: items.map(({ key: _k, locked: _l, ...it }) => it) }), [d, items]);
  const [baseline, setBaseline] = useState(() => JSON.stringify(draft));
  const dirty = JSON.stringify(draft) !== baseline;
  const guard = useUnsavedGuard(dirty);
  const saving = fetcher.state !== 'idle';

  const localErrors = useMemo(() => validateSubmissionDraft(draft), [draft]);
  const errorFor = (k: string) => serverErrors[k] || ((submitted || touched[k]) && localErrors[k]) || undefined;
  const blur = (k: string) => setTouched((t) => ({ ...t, [k]: true }));
  const set = <K extends keyof SubmissionDraft>(k: K, v: SubmissionDraft[K]) => setD((p) => ({ ...p, [k]: v }));
  const setItem = (key: string, patch: Partial<FormItem>) =>
    setItems((list) => list.map((it) => (it.key === key ? { ...it, ...patch } : it)));

  const pickCustomer = (c: CustomerOption | null) => {
    setCustomer(c);
    setD((p) => ({
      ...p,
      userId: c?.id ?? '',
      // Prefill empty contact fields from the account; never overwrite what the admin typed.
      contactName: p.contactName || (c ? customerName(c) : ''),
      contactPhone: p.contactPhone || c?.phone || '',
      contactEmail: p.contactEmail || c?.email || '',
      shippingAddress: p.shippingAddress || c?.detailedAddress || '',
    }));
  };

  useEffect(() => {
    if (fetcher.state !== 'idle' || !fetcher.data) return;
    const res = fetcher.data;
    if (res.ok) {
      toast.success(res.message || 'Đã lưu hồ sơ');
      setBaseline(JSON.stringify(draft));
      guard.allowNextNavigation();
      navigate(res.id ? `/admin/grading/${res.id}` : cancelTo);
    } else {
      setServerErrors(res.errors ?? (res.message ? { form: res.message } : {}));
      toast.error(res.message || 'Chưa lưu được hồ sơ');
      requestAnimationFrame(() => summaryRef.current?.focus());
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fetcher.state, fetcher.data]);

  const save = () => {
    setSubmitted(true);
    setServerErrors({});
    if (Object.keys(localErrors).length) {
      requestAnimationFrame(() => summaryRef.current?.focus());
      return;
    }
    fetcher.submit({ intent: 'save', payload: JSON.stringify(draft) }, { method: 'post' });
  };

  const allErrors = { ...(submitted ? localErrors : {}), ...serverErrors };
  const errorKeys = Object.keys(allErrors);
  const fieldId = (k: string) => (k.startsWith('items.') ? `gr-${k.replace(/\./g, '-')}` : `gr-${k}`);

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
      className="space-y-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <Button type="button" variant="outline" size="icon" asChild className="shrink-0 rounded-xl">
            <Link to={cancelTo} aria-label="Quay lại">
              <ArrowLeft className="h-4 w-4" />
            </Link>
          </Button>
          <div className="min-w-0">
            <h1 className="text-text-main truncate text-[20px] font-bold">
              {mode === 'create' ? 'Tạo hồ sơ thẩm định thay khách' : `Sửa hồ sơ #${submissionNo}`}
            </h1>
            <p className="text-[12.5px] text-[#7a8196]" aria-live="polite">
              {saving
                ? 'Đang lưu…'
                : dirty
                  ? 'Có thay đổi chưa lưu'
                  : mode === 'create'
                    ? 'Chọn khách, nhập thẻ cần thẩm định rồi bấm Lưu'
                    : 'Chưa có thay đổi'}
            </p>
          </div>
        </div>
        <div className="flex gap-2">
          <Button type="button" variant="outline" asChild className="rounded-xl">
            <Link to={cancelTo}>Huỷ</Link>
          </Button>
          <Button
            type="submit"
            disabled={saving}
            className="bg-vca-900 hover:bg-vca-800 dark:bg-gold-400 dark:text-vca-950 rounded-xl font-semibold text-white"
          >
            {saving ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Save className="mr-1.5 h-4 w-4" />}
            {mode === 'create' ? 'Tạo hồ sơ' : 'Lưu thay đổi'}
          </Button>
        </div>
      </div>

      {errorKeys.length > 0 && (
        <div
          ref={summaryRef}
          tabIndex={-1}
          role="alert"
          className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-[13px] text-red-700 outline-none dark:border-red-500/20 dark:bg-red-500/10 dark:text-red-300"
        >
          <p className="flex items-center gap-1.5 font-semibold">
            <AlertCircle className="h-4 w-4" /> Còn {errorKeys.length} chỗ cần sửa:
          </p>
          <ul className="mt-1.5 list-disc space-y-0.5 pl-6">
            {errorKeys.map((k) => (
              <li key={k}>
                <a href={`#${fieldId(k)}`} className="underline-offset-2 hover:underline">
                  {errorName(k)}: {allErrors[k]}
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-5">
          <Panel title="Khách hàng" description="Hồ sơ sẽ hiện trong tài khoản của khách này.">
            <div className="space-y-4">
              <div>
                <FieldLabel htmlFor="gr-userId" required>
                  Tài khoản khách
                </FieldLabel>
                <CustomerPicker value={customer} onPick={pickCustomer} invalid={!!errorFor('userId')} />
                <FieldError>{errorFor('userId')}</FieldError>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <FieldLabel htmlFor="gr-contactName" required>
                    Người liên hệ
                  </FieldLabel>
                  <input
                    id="gr-contactName"
                    autoComplete="name"
                    value={d.contactName}
                    onChange={(e) => set('contactName', e.target.value)}
                    onBlur={() => blur('contactName')}
                    aria-invalid={!!errorFor('contactName')}
                    className={fieldCls}
                  />
                  <FieldError>{errorFor('contactName')}</FieldError>
                </div>
                <div>
                  <FieldLabel htmlFor="gr-contactPhone" required>
                    Số điện thoại
                  </FieldLabel>
                  <input
                    id="gr-contactPhone"
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    value={d.contactPhone}
                    onChange={(e) => set('contactPhone', e.target.value)}
                    onBlur={() => blur('contactPhone')}
                    aria-invalid={!!errorFor('contactPhone')}
                    placeholder="0901 234 567"
                    className={fieldCls}
                  />
                  <FieldError>{errorFor('contactPhone')}</FieldError>
                </div>
                <div>
                  <FieldLabel htmlFor="gr-contactEmail" hint="(không bắt buộc)">
                    Email
                  </FieldLabel>
                  <input
                    id="gr-contactEmail"
                    type="email"
                    inputMode="email"
                    autoComplete="email"
                    value={d.contactEmail ?? ''}
                    onChange={(e) => set('contactEmail', e.target.value)}
                    onBlur={() => blur('contactEmail')}
                    aria-invalid={!!errorFor('contactEmail')}
                    className={fieldCls}
                  />
                  <FieldError>{errorFor('contactEmail')}</FieldError>
                </div>
                <div>
                  <FieldLabel htmlFor="gr-shippingAddress" required>
                    Địa chỉ gửi trả thẻ
                  </FieldLabel>
                  <input
                    id="gr-shippingAddress"
                    autoComplete="street-address"
                    value={d.shippingAddress}
                    onChange={(e) => set('shippingAddress', e.target.value)}
                    onBlur={() => blur('shippingAddress')}
                    aria-invalid={!!errorFor('shippingAddress')}
                    placeholder="Số nhà, đường, phường, quận, tỉnh"
                    className={fieldCls}
                  />
                  <FieldError>{errorFor('shippingAddress')}</FieldError>
                </div>
              </div>
            </div>
          </Panel>

          <Panel
            title={`Thẻ cần thẩm định (${items.length}/${MAX_ITEMS})`}
            description="Mỗi thẻ sẽ được chấm điểm và cấp một mã chứng nhận riêng."
            actions={
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={items.length >= MAX_ITEMS}
                onClick={() => setItems((l) => [...l, emptyItem()])}
                className="rounded-lg"
              >
                <Plus className="mr-1 h-4 w-4" /> Thêm thẻ
              </Button>
            }
          >
            <div id="gr-items" className="space-y-3">
              {items.length >= MAX_ITEMS && (
                <p className="text-[12px] text-amber-700">Đã đủ {MAX_ITEMS} thẻ — tạo hồ sơ mới cho các thẻ còn lại.</p>
              )}
              <FieldError>{errorFor('items')}</FieldError>
              {items.map((it, idx) => (
                <fieldset key={it.key} className="border-line rounded-xl border p-3.5">
                  <legend className="flex w-full items-center justify-between gap-2 px-1 text-[12.5px] font-semibold text-[#6b7287]">
                    <span>
                      Thẻ {idx + 1}
                      {it.locked && (
                        <span className="ml-2 inline-flex items-center gap-1 font-normal text-emerald-700">
                          <Lock className="h-3 w-3" /> Đã cấp chứng nhận — chỉ xem
                        </span>
                      )}
                    </span>
                  </legend>
                  <div className="grid gap-3 sm:grid-cols-6">
                    <div className="sm:col-span-3">
                      <FieldLabel htmlFor={`gr-items-${idx}-cardName`} required>
                        Tên thẻ
                      </FieldLabel>
                      <input
                        id={`gr-items-${idx}-cardName`}
                        disabled={it.locked}
                        value={it.cardName}
                        onChange={(e) => setItem(it.key, { cardName: e.target.value })}
                        onBlur={() => blur(`items.${idx}.cardName`)}
                        aria-invalid={!!errorFor(`items.${idx}.cardName`)}
                        placeholder="Ví dụ: Pikachu ex"
                        className={fieldCls}
                      />
                      <FieldError>{errorFor(`items.${idx}.cardName`)}</FieldError>
                    </div>
                    <div className="sm:col-span-3">
                      <FieldLabel htmlFor={`gr-items-${idx}-setName`} required>
                        Bộ (set)
                      </FieldLabel>
                      <input
                        id={`gr-items-${idx}-setName`}
                        disabled={it.locked}
                        value={it.setName}
                        onChange={(e) => setItem(it.key, { setName: e.target.value })}
                        onBlur={() => blur(`items.${idx}.setName`)}
                        aria-invalid={!!errorFor(`items.${idx}.setName`)}
                        placeholder="Ví dụ: Scarlet & Violet 151"
                        className={fieldCls}
                      />
                      <FieldError>{errorFor(`items.${idx}.setName`)}</FieldError>
                    </div>
                    <div className="sm:col-span-2">
                      <FieldLabel htmlFor={`gr-items-${idx}-no`}>Số thẻ</FieldLabel>
                      <input
                        id={`gr-items-${idx}-no`}
                        disabled={it.locked}
                        value={it.cardNumber ?? ''}
                        onChange={(e) => setItem(it.key, { cardNumber: e.target.value })}
                        placeholder="025/165"
                        className={fieldCls}
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <FieldLabel htmlFor={`gr-items-${idx}-lang`}>Ngôn ngữ</FieldLabel>
                      <select
                        id={`gr-items-${idx}-lang`}
                        disabled={it.locked}
                        value={it.language ?? 'Japanese'}
                        onChange={(e) => setItem(it.key, { language: e.target.value })}
                        className={cn(fieldCls, 'cursor-pointer')}
                      >
                        {CARD_LANGUAGES.map((l) => (
                          <option key={l.value} value={l.value}>
                            {l.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="sm:col-span-1">
                      <FieldLabel htmlFor={`gr-items-${idx}-year`}>Năm</FieldLabel>
                      <input
                        id={`gr-items-${idx}-year`}
                        disabled={it.locked}
                        inputMode="numeric"
                        value={it.year ?? ''}
                        onChange={(e) => setItem(it.key, { year: e.target.value.replace(/\D/g, '').slice(0, 4) })}
                        placeholder="2023"
                        className={fieldCls}
                      />
                    </div>
                    <div className="sm:col-span-1">
                      <FieldLabel htmlFor={`gr-items-${idx}-rarity`}>Độ hiếm</FieldLabel>
                      <input
                        id={`gr-items-${idx}-rarity`}
                        disabled={it.locked}
                        value={it.rarity ?? ''}
                        onChange={(e) => setItem(it.key, { rarity: e.target.value })}
                        placeholder="SAR"
                        className={fieldCls}
                      />
                    </div>
                    <div className="sm:col-span-5">
                      <FieldLabel htmlFor={`gr-items-${idx}-cond`}>Tình trạng ghi nhận</FieldLabel>
                      <input
                        id={`gr-items-${idx}-cond`}
                        disabled={it.locked}
                        value={it.conditionNotes ?? ''}
                        onChange={(e) => setItem(it.key, { conditionNotes: e.target.value })}
                        placeholder="Ví dụ: Trầy nhẹ góc trái"
                        className={fieldCls}
                      />
                    </div>
                    <div className="flex items-end sm:col-span-1">
                      <Button
                        type="button"
                        variant="outline"
                        disabled={it.locked}
                        title={it.locked ? 'Thẻ đã cấp chứng nhận không thể xoá' : undefined}
                        onClick={() => setItems((l) => l.filter((x) => x.key !== it.key))}
                        className="h-10 w-full rounded-xl text-red-600 hover:bg-red-50 hover:text-red-700"
                        aria-label={`Bỏ thẻ ${idx + 1}`}
                      >
                        <Trash2 className="h-4 w-4" />
                        <span className="sm:hidden">Bỏ thẻ</span>
                      </Button>
                    </div>
                  </div>
                </fieldset>
              ))}
              {items.length === 0 && (
                <button
                  type="button"
                  onClick={() => setItems([emptyItem()])}
                  className="border-line text-vca-700 hover:bg-vca-50 flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-dashed py-6 text-[13px] font-medium"
                >
                  <Plus className="h-4 w-4" /> Thêm thẻ đầu tiên
                </button>
              )}
            </div>
          </Panel>
        </div>

        <aside className="space-y-5">
          <Panel title="Dịch vụ & phí">
            <div className="space-y-4">
              <div>
                <FieldLabel htmlFor="gr-serviceLevel">Gói dịch vụ</FieldLabel>
                <select
                  id="gr-serviceLevel"
                  value={d.serviceLevel ?? 'STANDARD'}
                  onChange={(e) => set('serviceLevel', e.target.value)}
                  className={cn(fieldCls, 'cursor-pointer')}
                >
                  {SERVICE_LEVELS.map((l) => (
                    <option key={l.value} value={l.value}>
                      {l.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <FieldLabel htmlFor="gr-serviceFee" hint="(có thể nhập sau)">
                  Phí thẩm định
                </FieldLabel>
                <CurrencyInput
                  id="gr-serviceFee"
                  value={d.serviceFee ?? undefined}
                  onChange={(v) => set('serviceFee', v ?? null)}
                  className="h-10 rounded-xl"
                />
                <FieldError>{errorFor('serviceFee')}</FieldError>
              </div>
              <label className="text-text-main flex cursor-pointer items-center gap-2 text-[13px]">
                <input
                  type="checkbox"
                  checked={!!d.feePaid}
                  onChange={(e) => set('feePaid', e.target.checked)}
                  className="accent-vca-700 h-4 w-4"
                />
                Khách đã thanh toán phí
              </label>
            </div>
          </Panel>

          <Panel title="Tiến độ">
            <div className="space-y-4">
              {mode === 'create' && (
                <div>
                  <FieldLabel htmlFor="gr-initialStatus">Trạng thái ban đầu</FieldLabel>
                  <select
                    id="gr-initialStatus"
                    value={d.initialStatus ?? 'SUBMITTED'}
                    onChange={(e) => set('initialStatus', e.target.value as SubmissionDraft['initialStatus'])}
                    className={cn(fieldCls, 'cursor-pointer')}
                  >
                    {INITIAL_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {gradingStatusLabel(s)}
                      </option>
                    ))}
                  </select>
                  <p className="mt-1 text-[12px] text-[#7a8196]">
                    Chọn “Đã nhận thẻ” nếu khách mang thẻ tới cửa hàng — hạn xử lý bắt đầu tính ngay.
                  </p>
                </div>
              )}
              <div>
                <FieldLabel htmlFor="gr-trackingCode" hint="(không bắt buộc)">
                  Mã vận đơn
                </FieldLabel>
                <input
                  id="gr-trackingCode"
                  value={d.trackingCode ?? ''}
                  onChange={(e) => set('trackingCode', e.target.value)}
                  placeholder="Ví dụ: GHN123456789"
                  className={fieldCls}
                />
              </div>
            </div>
          </Panel>

          <Panel title="Ghi chú">
            <div className="space-y-4">
              <div>
                <FieldLabel htmlFor="gr-customerNote" count={(d.customerNote ?? '').length} max={500}>
                  Yêu cầu của khách
                </FieldLabel>
                <textarea
                  id="gr-customerNote"
                  rows={3}
                  maxLength={500}
                  value={d.customerNote ?? ''}
                  onChange={(e) => set('customerNote', e.target.value)}
                  className={cn(fieldCls, 'h-auto resize-y py-2.5')}
                />
              </div>
              <div>
                <FieldLabel htmlFor="gr-notes" hint="(khách không thấy)" count={(d.notes ?? '').length} max={1000}>
                  Ghi chú nội bộ
                </FieldLabel>
                <textarea
                  id="gr-notes"
                  rows={3}
                  maxLength={1000}
                  value={d.notes ?? ''}
                  onChange={(e) => set('notes', e.target.value)}
                  className={cn(fieldCls, 'h-auto resize-y py-2.5')}
                />
              </div>
            </div>
          </Panel>
        </aside>
      </div>

      {guard.dialog}
    </form>
  );
}
