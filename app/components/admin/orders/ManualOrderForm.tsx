import type { ManualOrderErrors, ManualOrderInput, OrderStatusCode } from '~/lib/order-status';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useBlocker, useFetcher, useNavigate } from 'react-router';
import { AlertCircle, ImageOff, Loader2, Minus, Plus, Search, Trash2, UserRound } from 'lucide-react';
import { toast } from 'sonner';
import { CountedTextarea, FieldError, FieldLabel, useDebounced } from '~/components/admin/kit';
import { Button } from '~/components/ui/button';
import { ConfirmDialog } from '~/components/ui/confirm-dialog';
import { CurrencyInput } from '~/components/ui/currency-input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '~/components/ui/select';
import { computeOrderTotals, ORDER_STATUS_META, ORDER_STATUSES, validateManualOrder } from '~/lib/order-status';
import { cn } from '~/lib/utils';
import { vnd } from './OrderBadges';

type Customer = { id: string; name: string; email: string; phone: string; address: string | null; avatar: string | null };
type Variant = { id: string; name: string; price: number; stock: number; image: string | null };
type ProductHit = {
  id: string;
  name: string;
  price: number;
  stock: number;
  status: string;
  image: string | null;
  hasVariants: boolean;
  variants: Variant[];
};
type Line = {
  key: string;
  productId: string;
  name: string;
  image: string | null;
  hasVariants: boolean;
  variants: Variant[];
  variantId: string | null;
  quantity: number;
  unitPrice: number;
  stock: number;
};
type PickerData = { customers: Customer[] | null; products: ProductHit[] | null };
type CreateResult = { ok: boolean; message: string; id?: string; errors?: ManualOrderErrors };

const PAYMENT_PRESETS = [
  { key: 'cash-paid', method: 'cash', status: 'PAID', label: 'Đã thanh toán tiền mặt', hint: 'Khách trả tại cửa hàng' },
  {
    key: 'bank-paid',
    method: 'bank_transfer',
    status: 'PAID',
    label: 'Đã thanh toán chuyển khoản',
    hint: 'Đã thấy tiền vào tài khoản',
  },
  {
    key: 'cod-unpaid',
    method: 'cod',
    status: 'UNPAID',
    label: 'Chưa thanh toán · thu khi giao (COD)',
    hint: 'Shipper thu tiền khi giao',
  },
  {
    key: 'bank-unpaid',
    method: 'bank_transfer',
    status: 'UNPAID',
    label: 'Chưa thanh toán · chờ chuyển khoản',
    hint: 'Khách sẽ chuyển khoản sau',
  },
] as const;

const inputCls =
  'h-10 w-full rounded-xl border border-line bg-white px-3 text-[13.5px] text-text-main outline-none transition placeholder:text-[#9aa1b3] focus:border-vca-500/50 focus:ring-4 focus:ring-vca-500/10 dark:bg-white/[0.03] aria-[invalid=true]:border-red-400';

const FIELD_IDS: Record<string, string> = {
  name: 'mo-name',
  phone: 'mo-phone',
  email: 'mo-email',
  address: 'mo-address',
  lines: 'mo-product-search',
  shippingFee: 'mo-ship',
  discount: 'mo-discount',
  paymentMethod: 'mo-pay-cash-paid',
  paymentStatus: 'mo-pay-cash-paid',
  status: 'mo-status',
  note: 'mo-note',
};
const FIELD_NAMES: Record<string, string> = {
  name: 'Tên người nhận',
  phone: 'Số điện thoại',
  email: 'Email',
  address: 'Địa chỉ giao hàng',
  lines: 'Sản phẩm',
  shippingFee: 'Phí giao hàng',
  discount: 'Giảm giá',
  paymentMethod: 'Thanh toán',
  paymentStatus: 'Thanh toán',
  status: 'Trạng thái đơn',
  note: 'Ghi chú',
};

function Card({
  title,
  step,
  children,
  aside,
}: {
  title: string;
  step: number;
  children: React.ReactNode;
  aside?: React.ReactNode;
}) {
  return (
    <section className="border-line rounded-2xl border bg-white p-5 shadow-xs dark:border-white/10 dark:bg-[#171c22]">
      <header className="mb-4 flex items-center justify-between gap-2">
        <h2 className="text-text-main flex items-center gap-2 text-[15px] font-bold">
          <span className="bg-vca-50 text-vca-700 dark:bg-vca-500/15 dark:text-gold-300 grid h-6 w-6 place-items-center rounded-full text-[12px] font-bold">
            {step}
          </span>
          {title}
        </h2>
        {aside}
      </header>
      {children}
    </section>
  );
}

export function ManualOrderForm() {
  const navigate = useNavigate();
  const submitter = useFetcher<CreateResult>();
  const customerFetcher = useFetcher<PickerData>();
  const productFetcher = useFetcher<PickerData>();
  const saving = submitter.state !== 'idle';

  const [mode, setMode] = useState<'account' | 'guest'>('account');
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [lines, setLines] = useState<Line[]>([]);
  const [shippingFee, setShippingFee] = useState(0);
  const [discount, setDiscount] = useState(0);
  const [payPreset, setPayPreset] = useState<(typeof PAYMENT_PRESETS)[number]['key']>('cod-unpaid');
  const [status, setStatus] = useState<OrderStatusCode>('CONFIRMED');
  const [note, setNote] = useState('');

  const [errors, setErrors] = useState<ManualOrderErrors>({});
  const [showSummary, setShowSummary] = useState(false);
  const [done, setDone] = useState(false);
  const summaryRef = useRef<HTMLDivElement>(null);

  const preset = PAYMENT_PRESETS.find((p) => p.key === payPreset)!;
  const input: ManualOrderInput = {
    customerId: mode === 'account' ? (customer?.id ?? null) : null,
    name,
    phone,
    email,
    address,
    lines: lines.map((l) => ({
      productId: l.productId,
      variantId: l.variantId,
      quantity: l.quantity,
      unitPrice: l.unitPrice,
      stock: l.stock,
      hasVariants: l.hasVariants,
    })),
    shippingFee,
    discount,
    paymentMethod: preset.method,
    paymentStatus: preset.status,
    status,
    note,
  };
  const totals = computeOrderTotals(input.lines, shippingFee, discount);
  const dirty = !done && (!!customer || !!name || !!phone || !!address || lines.length > 0 || !!note);

  /* ── validation: on blur per field, all on submit; while typing only clear an error ── */
  const validateField = (key: keyof ManualOrderErrors) => {
    const all = validateManualOrder(input);
    setErrors((e) => {
      const next = { ...e, [key]: all[key] };
      if (key === 'lines') next.lineErrors = all.lineErrors;
      if (!next[key]) delete next[key];
      return next;
    });
  };
  const clearIfFixed = (key: keyof ManualOrderErrors, patch: Partial<ManualOrderInput>) => {
    if (!errors[key]) return;
    const all = validateManualOrder({ ...input, ...patch });
    if (!all[key]) setErrors((e) => ({ ...e, [key]: undefined }));
  };
  // Line errors follow the lines once they were shown.
  useEffect(() => {
    if (!errors.lines && !errors.lineErrors) return;
    const all = validateManualOrder(input);
    setErrors((e) => ({ ...e, lines: all.lines, lineErrors: all.lineErrors }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lines]);

  /* ── customer picker ── */
  const [custQuery, setCustQuery] = useState('');
  const [custOpen, setCustOpen] = useState(false);
  const custDebounced = useDebounced(custQuery, 300);
  useEffect(() => {
    if (mode === 'account' && custOpen)
      customerFetcher.load(`/admin/orders/new?intent=customers&q=${encodeURIComponent(custDebounced.trim())}`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [custDebounced, custOpen, mode]);
  const pickCustomer = (c: Customer) => {
    setCustomer(c);
    setCustOpen(false);
    setCustQuery('');
    setName(c.name || '');
    setPhone(c.phone || '');
    setEmail(c.email || '');
    if (c.address && !address) setAddress(c.address);
    setErrors((e) => ({ ...e, name: undefined, phone: undefined, email: undefined }));
  };

  /* ── product picker ── */
  const [prodQuery, setProdQuery] = useState('');
  const [prodOpen, setProdOpen] = useState(false);
  const prodDebounced = useDebounced(prodQuery, 300);
  useEffect(() => {
    if (prodOpen) productFetcher.load(`/admin/orders/new?intent=products&q=${encodeURIComponent(prodDebounced.trim())}`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prodDebounced, prodOpen]);

  const addLine = (p: ProductHit, v?: Variant) => {
    const existing = lines.findIndex((l) => l.productId === p.id && (l.variantId ?? null) === (v?.id ?? null));
    if (existing >= 0) {
      setLines((ls) => ls.map((l, i) => (i === existing ? { ...l, quantity: Math.min(l.quantity + 1, Math.max(l.stock, 1)) } : l)));
    } else {
      setLines((ls) => [
        ...ls,
        {
          key: `${p.id}:${v?.id ?? ''}:${Date.now()}`,
          productId: p.id,
          name: p.name,
          image: v?.image || p.image,
          hasVariants: p.hasVariants,
          variants: p.variants,
          variantId: v?.id ?? null,
          quantity: 1,
          unitPrice: v ? v.price : p.price,
          stock: v ? v.stock : p.hasVariants ? 0 : p.stock,
        },
      ]);
    }
    toast.success(`Đã thêm ${p.name}${v ? ` (${v.name})` : ''}`);
  };
  const updateLine = (i: number, patch: Partial<Line>) => setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  const setLineVariant = (i: number, variantId: string) => {
    const l = lines[i];
    const v = l.variants.find((x) => x.id === variantId);
    if (!v) return;
    updateLine(i, { variantId: v.id, unitPrice: v.price, stock: v.stock, image: v.image || l.image });
  };

  /* ── submit ── */
  const submit = () => {
    const all = validateManualOrder(input);
    setErrors(all);
    if (Object.keys(all).length) {
      setShowSummary(true);
      requestAnimationFrame(() => summaryRef.current?.focus());
      return;
    }
    setShowSummary(false);
    submitter.submit(input as any, { method: 'post', action: '/admin/orders/new', encType: 'application/json' });
  };
  useEffect(() => {
    if (submitter.state !== 'idle' || !submitter.data) return;
    const r = submitter.data;
    if (r.ok && r.id) {
      setDone(true);
      toast.success(r.message);
      // Navigate after the blocker sees done=true.
      setTimeout(() => navigate(`/admin/orders/${r.id}`), 0);
    } else {
      toast.error(r.message || 'Không tạo được đơn');
      if (r.errors) {
        setErrors(r.errors);
        setShowSummary(true);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [submitter.state, submitter.data]);

  /* ── leave guard ── */
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) => dirty && !saving && currentLocation.pathname !== nextLocation.pathname,
  );
  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [dirty]);

  const summaryItems = useMemo(
    () =>
      Object.entries(errors)
        .filter(([k, v]) => k !== 'lineErrors' && typeof v === 'string' && v)
        .filter(([k], i, arr) => !(k === 'paymentStatus' && arr.some(([x]) => x === 'paymentMethod'))) as [string, string][],
    [errors],
  );

  const customers = customerFetcher.data?.customers ?? [];
  const products = productFetcher.data?.products ?? [];

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      className="space-y-4"
    >
      {showSummary && summaryItems.length > 0 && (
        <div
          ref={summaryRef}
          tabIndex={-1}
          role="alert"
          className="rounded-2xl border border-red-200 bg-red-50 p-4 text-[13px] text-red-700 outline-none dark:border-red-500/20 dark:bg-red-500/10 dark:text-red-300"
        >
          <p className="flex items-center gap-1.5 font-semibold">
            <AlertCircle className="h-4 w-4" /> Còn {summaryItems.length} chỗ cần sửa trước khi tạo đơn
          </p>
          <ul className="mt-2 list-disc space-y-0.5 pl-6">
            {summaryItems.map(([k, msg]) => (
              <li key={k}>
                <a
                  href={`#${FIELD_IDS[k]}`}
                  className="underline-offset-2 hover:underline"
                  onClick={(e) => {
                    e.preventDefault();
                    document.getElementById(FIELD_IDS[k])?.focus();
                  }}
                >
                  {FIELD_NAMES[k]}: {msg}
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <div className="space-y-4 xl:col-span-7">
          {/* 1. Customer */}
          <Card
            step={1}
            title="Khách hàng"
            aside={
              <div
                role="radiogroup"
                aria-label="Loại khách"
                className="flex rounded-xl bg-[#f1f2f5] p-0.5 text-[12.5px] font-semibold dark:bg-white/5"
              >
                {(
                  [
                    ['account', 'Có tài khoản'],
                    ['guest', 'Khách lẻ'],
                  ] as const
                ).map(([k, label]) => (
                  <button
                    key={k}
                    type="button"
                    role="radio"
                    aria-checked={mode === k}
                    onClick={() => {
                      setMode(k);
                      if (k === 'guest') setCustomer(null);
                    }}
                    className={cn(
                      'cursor-pointer rounded-lg px-3 py-1.5 transition',
                      mode === k ? 'text-text-main bg-white shadow-xs dark:bg-white/15' : 'text-[#6b7287]',
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>
            }
          >
            {mode === 'account' && (
              <div className="mb-4">
                <FieldLabel htmlFor="mo-customer" hint="(tìm theo tên, email, SĐT)">
                  Tài khoản khách
                </FieldLabel>
                {customer ? (
                  <div className="border-vca-500/30 bg-vca-50/60 dark:bg-vca-500/10 flex items-center gap-3 rounded-xl border px-3 py-2.5">
                    <UserRound className="text-vca-700 dark:text-gold-300 h-5 w-5" />
                    <div className="min-w-0 flex-1 text-[13px]">
                      <div className="text-text-main font-semibold">{customer.name}</div>
                      <div className="truncate text-[12px] text-[#7a8196]">
                        {customer.email} · {customer.phone}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setCustomer(null)}
                      className="text-vca-700 dark:text-gold-300 cursor-pointer rounded-lg px-2 py-1 text-[12.5px] font-semibold hover:bg-white dark:hover:bg-white/10"
                    >
                      Đổi khách
                    </button>
                  </div>
                ) : (
                  <div className="relative">
                    <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#8a91a5]" />
                    <input
                      id="mo-customer"
                      value={custQuery}
                      onChange={(e) => {
                        setCustQuery(e.target.value);
                        setCustOpen(true);
                      }}
                      onFocus={() => setCustOpen(true)}
                      onBlur={() => setTimeout(() => setCustOpen(false), 150)}
                      placeholder="Gõ để tìm khách hàng…"
                      autoComplete="off"
                      role="combobox"
                      aria-expanded={custOpen}
                      aria-controls="mo-customer-list"
                      className={cn(inputCls, 'pl-9')}
                    />
                    {custOpen && (
                      <ul
                        id="mo-customer-list"
                        role="listbox"
                        className="border-line absolute z-20 mt-1 max-h-72 w-full overflow-y-auto rounded-xl border bg-white p-1 shadow-lg dark:border-white/10 dark:bg-[#1d232b]"
                      >
                        {customerFetcher.state !== 'idle' && !customers.length ? (
                          <li className="flex items-center gap-2 px-3 py-2.5 text-[13px] text-[#7a8196]">
                            <Loader2 className="h-4 w-4 animate-spin" /> Đang tìm…
                          </li>
                        ) : customers.length === 0 ? (
                          <li className="px-3 py-2.5 text-[13px] text-[#7a8196]">
                            {customerFetcher.data ? 'Không tìm thấy khách. Chọn “Khách lẻ” để nhập tay.' : 'Gõ để tìm khách hàng'}
                          </li>
                        ) : (
                          customers.map((c) => (
                            <li key={c.id} role="option" aria-selected={false}>
                              <button
                                type="button"
                                onMouseDown={(e) => e.preventDefault()}
                                onClick={() => pickCustomer(c)}
                                className="w-full cursor-pointer rounded-lg px-3 py-2 text-left text-[13px] hover:bg-[#f4f5f8] dark:hover:bg-white/5"
                              >
                                <div className="text-text-main font-semibold">{c.name}</div>
                                <div className="text-[12px] text-[#7a8196]">
                                  {c.email} · {c.phone}
                                </div>
                              </button>
                            </li>
                          ))
                        )}
                      </ul>
                    )}
                  </div>
                )}
                <p className="mt-1 text-[12px] text-[#7a8196]">
                  Có thể bỏ trống và nhập tay thông tin bên dưới; đơn sẽ không gắn với tài khoản nào.
                </p>
              </div>
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <FieldLabel htmlFor="mo-name" required>
                  Tên người nhận
                </FieldLabel>
                <input
                  id="mo-name"
                  value={name}
                  autoComplete="name"
                  maxLength={120}
                  aria-invalid={!!errors.name}
                  aria-describedby={errors.name ? 'mo-name-err' : undefined}
                  onChange={(e) => {
                    setName(e.target.value);
                    clearIfFixed('name', { name: e.target.value });
                  }}
                  onBlur={() => validateField('name')}
                  className={inputCls}
                />
                <div id="mo-name-err">
                  <FieldError>{errors.name}</FieldError>
                </div>
              </div>
              <div>
                <FieldLabel htmlFor="mo-phone" required>
                  Số điện thoại
                </FieldLabel>
                <input
                  id="mo-phone"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  value={phone}
                  maxLength={20}
                  placeholder="0912345678"
                  aria-invalid={!!errors.phone}
                  onChange={(e) => {
                    setPhone(e.target.value);
                    clearIfFixed('phone', { phone: e.target.value });
                  }}
                  onBlur={() => validateField('phone')}
                  className={inputCls}
                />
                <FieldError>{errors.phone}</FieldError>
              </div>
              <div className="sm:col-span-2">
                <FieldLabel htmlFor="mo-email" hint="(không bắt buộc)">
                  Email
                </FieldLabel>
                <input
                  id="mo-email"
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  value={email}
                  maxLength={160}
                  aria-invalid={!!errors.email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    clearIfFixed('email', { email: e.target.value });
                  }}
                  onBlur={() => validateField('email')}
                  className={inputCls}
                />
                <FieldError>{errors.email}</FieldError>
              </div>
            </div>
          </Card>

          {/* 2. Products */}
          <Card step={2} title="Sản phẩm">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#8a91a5]" />
              <input
                id="mo-product-search"
                value={prodQuery}
                onChange={(e) => {
                  setProdQuery(e.target.value);
                  setProdOpen(true);
                }}
                onFocus={() => setProdOpen(true)}
                onBlur={() => setTimeout(() => setProdOpen(false), 150)}
                placeholder="Gõ tên sản phẩm để thêm vào đơn…"
                autoComplete="off"
                role="combobox"
                aria-expanded={prodOpen}
                aria-controls="mo-product-list"
                aria-invalid={!!errors.lines && !lines.length}
                className={cn(inputCls, 'pl-9')}
              />
              {prodOpen && (
                <ul
                  id="mo-product-list"
                  role="listbox"
                  className="border-line absolute z-20 mt-1 max-h-96 w-full overflow-y-auto rounded-xl border bg-white p-1 shadow-lg dark:border-white/10 dark:bg-[#1d232b]"
                >
                  {productFetcher.state !== 'idle' && !products.length ? (
                    <li className="flex items-center gap-2 px-3 py-2.5 text-[13px] text-[#7a8196]">
                      <Loader2 className="h-4 w-4 animate-spin" /> Đang tìm…
                    </li>
                  ) : products.length === 0 ? (
                    <li className="px-3 py-2.5 text-[13px] text-[#7a8196]">
                      {productFetcher.data ? `Không có sản phẩm nào tên “${prodQuery}”` : 'Gõ để tìm sản phẩm'}
                    </li>
                  ) : (
                    products.map((p) => (
                      <li
                        key={p.id}
                        role="option"
                        aria-selected={false}
                        className="rounded-lg px-2 py-2 hover:bg-[#f8f9fb] dark:hover:bg-white/5"
                      >
                        <div className="flex items-center gap-2.5">
                          <Thumb src={p.image} />
                          <div className="min-w-0 flex-1 text-[13px]">
                            <div className="text-text-main truncate font-semibold">{p.name}</div>
                            <div className="text-[12px] text-[#7a8196]">
                              {p.hasVariants ? `${p.variants.length} phiên bản` : `${vnd(p.price)} · Còn ${p.stock}`}
                              {p.status !== 'ACTIVE' && (
                                <span className="ml-1.5 rounded bg-amber-50 px-1.5 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300">
                                  {p.status === 'DRAFT' ? 'Bản nháp' : 'Hết hàng'}
                                </span>
                              )}
                            </div>
                          </div>
                          {!p.hasVariants && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={p.stock < 1}
                              onMouseDown={(e) => e.preventDefault()}
                              onClick={() => addLine(p)}
                              className="h-8 cursor-pointer rounded-lg"
                            >
                              {p.stock < 1 ? 'Hết hàng' : 'Thêm'}
                            </Button>
                          )}
                        </div>
                        {p.hasVariants && (
                          <div className="mt-1.5 flex flex-wrap gap-1.5 pl-[46px]">
                            {p.variants.map((v) => (
                              <button
                                key={v.id}
                                type="button"
                                disabled={v.stock < 1}
                                onMouseDown={(e) => e.preventDefault()}
                                onClick={() => addLine(p, v)}
                                title={v.stock < 1 ? 'Phiên bản này đã hết hàng' : undefined}
                                className="border-line text-text-main hover:border-vca-500/50 hover:bg-vca-50 dark:hover:bg-vca-500/10 cursor-pointer rounded-lg border px-2 py-1 text-[12px] disabled:cursor-not-allowed disabled:opacity-50 dark:border-white/10"
                              >
                                {v.name} · {vnd(v.price)} · {v.stock < 1 ? 'Hết' : `còn ${v.stock}`}
                              </button>
                            ))}
                          </div>
                        )}
                      </li>
                    ))
                  )}
                </ul>
              )}
            </div>
            {errors.lines && !errors.lineErrors && <FieldError>{errors.lines}</FieldError>}

            {lines.length === 0 ? (
              <p className="border-line mt-4 rounded-xl border border-dashed px-4 py-6 text-center text-[13px] text-[#7a8196] dark:border-white/10">
                Chưa có sản phẩm nào. Tìm và bấm “Thêm” ở ô phía trên.
              </p>
            ) : (
              <ul className="divide-line mt-4 divide-y dark:divide-white/10">
                {lines.map((l, i) => {
                  const err = errors.lineErrors?.[i];
                  return (
                    <li key={l.key} className="py-3">
                      <div className="flex flex-wrap items-center gap-3">
                        <Thumb src={l.image} />
                        <div className="min-w-[160px] flex-1 text-[13px]">
                          <div className="text-text-main line-clamp-2 font-semibold">{l.name}</div>
                          {l.hasVariants ? (
                            <Select value={l.variantId ?? ''} onValueChange={(v) => setLineVariant(i, v)}>
                              <SelectTrigger
                                className="mt-1 h-8 w-full max-w-[260px] rounded-lg text-[12.5px]"
                                aria-label={`Phiên bản của ${l.name}`}
                              >
                                <SelectValue placeholder="Chọn phiên bản" />
                              </SelectTrigger>
                              <SelectContent>
                                {l.variants.map((v) => (
                                  <SelectItem key={v.id} value={v.id} disabled={v.stock < 1}>
                                    {v.name} · {vnd(v.price)} · {v.stock < 1 ? 'Hết hàng' : `còn ${v.stock}`}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          ) : (
                            <div className="text-[12px] text-[#7a8196]">Còn {l.stock} trong kho</div>
                          )}
                        </div>
                        <div
                          className="border-line flex items-center rounded-xl border dark:border-white/10"
                          aria-label={`Số lượng ${l.name}`}
                        >
                          <button
                            type="button"
                            aria-label="Giảm"
                            disabled={l.quantity <= 1}
                            onClick={() => updateLine(i, { quantity: l.quantity - 1 })}
                            className="grid h-9 w-8 cursor-pointer place-items-center disabled:opacity-40"
                          >
                            <Minus className="h-3.5 w-3.5" />
                          </button>
                          <input
                            type="text"
                            inputMode="numeric"
                            value={l.quantity}
                            onChange={(e) =>
                              updateLine(i, {
                                quantity: Math.max(0, Math.min(999, parseInt(e.target.value.replace(/\D/g, '') || '0', 10))),
                              })
                            }
                            className="h-9 w-11 bg-transparent text-center text-[13px] tabular-nums outline-none"
                            aria-label="Số lượng"
                          />
                          <button
                            type="button"
                            aria-label="Tăng"
                            onClick={() => updateLine(i, { quantity: l.quantity + 1 })}
                            className="grid h-9 w-8 cursor-pointer place-items-center"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        </div>
                        <div className="w-[150px]">
                          <CurrencyInput
                            value={l.unitPrice}
                            onChange={(v) => updateLine(i, { unitPrice: v ?? 0 })}
                            currencySuffix="₫"
                            className="h-9 rounded-xl"
                            aria-label={`Đơn giá ${l.name}`}
                          />
                        </div>
                        <div className="text-text-main w-[110px] text-right text-[13px] font-bold tabular-nums">
                          {vnd(l.unitPrice * l.quantity)}
                        </div>
                        <button
                          type="button"
                          aria-label={`Bỏ ${l.name} khỏi đơn`}
                          onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))}
                          className="grid h-8 w-8 cursor-pointer place-items-center rounded-lg text-[#8a91a5] hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-500/10"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                      {err && <FieldError>{err}</FieldError>}
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>

          {/* 3. Shipping */}
          <Card step={3} title="Giao hàng">
            <FieldLabel htmlFor="mo-address" required count={address.length} max={500}>
              Địa chỉ giao hàng
            </FieldLabel>
            <textarea
              id="mo-address"
              rows={2}
              value={address}
              maxLength={500}
              autoComplete="street-address"
              placeholder="Số nhà, đường, phường/xã, quận/huyện, tỉnh/thành. Ghi “Nhận tại cửa hàng” nếu khách lấy trực tiếp."
              aria-invalid={!!errors.address}
              onChange={(e) => {
                setAddress(e.target.value);
                clearIfFixed('address', { address: e.target.value });
              }}
              onBlur={() => validateField('address')}
              className={cn(inputCls, 'h-auto resize-y py-2.5')}
            />
            <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
              <FieldError>{errors.address}</FieldError>
              <button
                type="button"
                onClick={() => {
                  setAddress('Nhận tại cửa hàng');
                  setErrors((e) => ({ ...e, address: undefined }));
                }}
                className="text-vca-700 dark:text-gold-300 cursor-pointer text-[12.5px] font-semibold hover:underline"
              >
                Khách nhận tại cửa hàng
              </button>
            </div>
          </Card>
        </div>

        {/* Right column */}
        <div className="space-y-4 xl:col-span-5">
          <Card step={4} title="Thanh toán & trạng thái">
            <fieldset>
              <legend className="text-text-main mb-2 text-[13px] font-semibold">
                Tình trạng thanh toán<span className="ml-0.5 text-red-500">*</span>
              </legend>
              <div className="grid grid-cols-1 gap-2">
                {PAYMENT_PRESETS.map((p) => (
                  <label
                    key={p.key}
                    className={cn(
                      'flex cursor-pointer items-start gap-2.5 rounded-xl border px-3 py-2.5 transition',
                      payPreset === p.key
                        ? 'border-vca-500/60 bg-vca-50/70 dark:bg-vca-500/10'
                        : 'border-line hover:border-vca-500/30 dark:border-white/10',
                    )}
                  >
                    <input
                      id={`mo-pay-${p.key}`}
                      type="radio"
                      name="mo-pay"
                      checked={payPreset === p.key}
                      onChange={() => setPayPreset(p.key)}
                      className="accent-vca-700 mt-0.5"
                    />
                    <span className="text-[13px]">
                      <span className="text-text-main block font-semibold">{p.label}</span>
                      <span className="text-[12px] text-[#7a8196]">{p.hint}</span>
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>

            <div className="mt-4">
              <FieldLabel htmlFor="mo-status" required>
                Trạng thái ban đầu của đơn
              </FieldLabel>
              <Select value={status} onValueChange={(v) => setStatus(v as OrderStatusCode)}>
                <SelectTrigger id="mo-status" className="h-10 w-full rounded-xl">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ORDER_STATUSES.filter((s) => s !== 'CANCELLED' && s !== 'RETURNED').map((s) => (
                    <SelectItem key={s} value={s}>
                      {ORDER_STATUS_META[s].label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="mt-1 text-[12px] text-[#7a8196]">
                {ORDER_STATUS_META[status].hint}. Chọn “Đã giao” nếu khách đã nhận hàng tại cửa hàng.
              </p>
              <FieldError>{errors.status}</FieldError>
            </div>

            <div className="mt-4">
              <FieldLabel htmlFor="mo-note" hint="(không bắt buộc)">
                Ghi chú
              </FieldLabel>
              <CountedTextarea
                id="mo-note"
                value={note}
                onChange={setNote}
                max={1000}
                rows={3}
                placeholder="VD: Giao giờ hành chính, gói quà…"
                invalid={!!errors.note}
              />
              <FieldError>{errors.note}</FieldError>
            </div>
          </Card>

          <section className="border-line sticky top-4 rounded-2xl border bg-white p-5 shadow-xs dark:border-white/10 dark:bg-[#171c22]">
            <h2 className="text-text-main mb-3 text-[15px] font-bold">Tổng tiền</h2>
            <div className="space-y-2 text-[13px]">
              <div className="flex justify-between">
                <span className="text-[#7a8196]">Tiền hàng ({lines.reduce((s, l) => s + l.quantity, 0)} sản phẩm)</span>
                <span className="font-semibold tabular-nums">{vnd(totals.subtotal)}</span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <label htmlFor="mo-ship" className="text-[#7a8196]">
                  Phí giao hàng
                </label>
                <div className="w-[160px]">
                  <CurrencyInput
                    id="mo-ship"
                    value={shippingFee}
                    onChange={(v) => {
                      setShippingFee(v ?? 0);
                      clearIfFixed('shippingFee', { shippingFee: v ?? 0 });
                    }}
                    currencySuffix="₫"
                    className="h-9 rounded-xl"
                  />
                </div>
              </div>
              <FieldError>{errors.shippingFee}</FieldError>
              <div className="flex items-center justify-between gap-3">
                <label htmlFor="mo-discount" className="text-[#7a8196]">
                  Giảm giá
                </label>
                <div className="w-[160px]">
                  <CurrencyInput
                    id="mo-discount"
                    value={discount}
                    aria-invalid={!!errors.discount}
                    onChange={(v) => {
                      setDiscount(v ?? 0);
                      clearIfFixed('discount', { discount: v ?? 0 });
                    }}
                    onBlur={() => validateField('discount')}
                    currencySuffix="₫"
                    className="h-9 rounded-xl"
                  />
                </div>
              </div>
              <FieldError>{errors.discount}</FieldError>
              <div className="border-line text-text-main flex items-center justify-between border-t pt-3 text-[16px] font-black dark:border-white/10">
                <span>Khách cần trả</span>
                <span className="tabular-nums">{vnd(totals.total)}</span>
              </div>
            </div>
            <Button
              type="submit"
              disabled={saving}
              className="bg-vca-700 hover:bg-vca-800 mt-4 h-11 w-full cursor-pointer rounded-xl text-[14px] font-semibold text-white"
            >
              {saving ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Đang tạo đơn…
                </>
              ) : (
                'Tạo đơn hàng'
              )}
            </Button>
            <p className="mt-2 text-[12px] text-[#7a8196]">Tồn kho được trừ ngay khi tạo đơn, giống đơn khách đặt trên web.</p>
          </section>
        </div>
      </div>

      <ConfirmDialog
        open={blocker.state === 'blocked'}
        onOpenChange={(o) => !o && blocker.state === 'blocked' && blocker.reset()}
        title="Rời trang và bỏ đơn đang nhập?"
        description="Thông tin khách và sản phẩm bạn đã nhập sẽ không được lưu."
        confirmLabel="Bỏ đơn này"
        cancelLabel="Tiếp tục nhập"
        onConfirm={() => {
          if (blocker.state === 'blocked') blocker.proceed();
        }}
      />
    </form>
  );
}

function Thumb({ src }: { src: string | null }) {
  return (
    <div className="border-line h-10 w-10 shrink-0 overflow-hidden rounded-lg border bg-[#f4f5f8] dark:border-white/10 dark:bg-white/5">
      {src ? (
        <img src={src} alt="" className="h-full w-full object-cover" loading="lazy" />
      ) : (
        <div className="grid h-full w-full place-items-center text-[#9aa1b3]">
          <ImageOff className="h-4 w-4" />
        </div>
      )}
    </div>
  );
}
