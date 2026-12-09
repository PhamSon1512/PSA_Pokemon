/**
 * Order & payment statuses — the single source of Vietnamese labels, tones and admin
 * transition rules for orders. Pure (no DB, no React) so both server and UI use it.
 */

export type Tone = 'success' | 'warning' | 'danger' | 'info' | 'neutral';

export const ORDER_STATUSES = ['PENDING', 'CONFIRMED', 'PACKING', 'SHIPPED', 'DELIVERED', 'CANCELLED', 'RETURNED'] as const;
export type OrderStatusCode = (typeof ORDER_STATUSES)[number];

export const PAYMENT_STATUSES = ['UNPAID', 'AWAITING_VERIFY', 'PAID', 'FAILED', 'REFUNDED'] as const;
export type PaymentStatusCode = (typeof PAYMENT_STATUSES)[number];

export const PAYMENT_METHODS = ['cod', 'bank_transfer', 'cash'] as const;
export type PaymentMethodCode = (typeof PAYMENT_METHODS)[number];

type Meta = { label: string; tone: Tone; hint: string };

export const ORDER_STATUS_META: Record<OrderStatusCode, Meta> = {
  PENDING: { label: 'Chờ xác nhận', tone: 'warning', hint: 'Đơn mới, chưa ai xử lý' },
  CONFIRMED: { label: 'Đã xác nhận', tone: 'info', hint: 'Đã chốt đơn với khách' },
  PACKING: { label: 'Đang đóng gói', tone: 'info', hint: 'Đang chuẩn bị hàng' },
  SHIPPED: { label: 'Đang giao', tone: 'info', hint: 'Đã bàn giao cho đơn vị vận chuyển' },
  DELIVERED: { label: 'Đã giao', tone: 'success', hint: 'Khách đã nhận hàng' },
  CANCELLED: { label: 'Đã hủy', tone: 'danger', hint: 'Đơn bị hủy, hàng được trả lại kho' },
  RETURNED: { label: 'Khách trả hàng', tone: 'neutral', hint: 'Khách đã trả lại hàng sau khi nhận' },
};

export const PAYMENT_STATUS_META: Record<PaymentStatusCode, Meta> = {
  UNPAID: { label: 'Chưa thanh toán', tone: 'warning', hint: 'Chưa nhận được tiền' },
  AWAITING_VERIFY: { label: 'Chờ kiểm tra tiền', tone: 'info', hint: 'Khách báo đã chuyển khoản, cần đối chiếu' },
  PAID: { label: 'Đã thanh toán', tone: 'success', hint: 'Đã nhận đủ tiền' },
  FAILED: { label: 'Thanh toán lỗi', tone: 'danger', hint: 'Chưa nhận được tiền hoặc chứng từ không hợp lệ' },
  REFUNDED: { label: 'Đã hoàn tiền', tone: 'neutral', hint: 'Đã trả lại tiền cho khách' },
};

export const PAYMENT_METHOD_LABELS: Record<PaymentMethodCode, string> = {
  cod: 'Thu tiền khi giao (COD)',
  bank_transfer: 'Chuyển khoản',
  cash: 'Tiền mặt tại cửa hàng',
};

export const ORDER_EVENT_LABELS: Record<string, string> = {
  created: 'Tạo đơn hàng',
  admin_created: 'Tạo bởi quản trị viên',
  status_changed: 'Đổi trạng thái đơn',
  cancelled: 'Hủy đơn hàng',
  payment_proof: 'Khách gửi chứng từ thanh toán',
  payment_verified: 'Kiểm tra thanh toán',
  payment_changed: 'Đổi trạng thái thanh toán',
  tracking_updated: 'Cập nhật mã vận đơn',
};

export function isOrderStatus(v: unknown): v is OrderStatusCode {
  return typeof v === 'string' && (ORDER_STATUSES as readonly string[]).includes(v);
}
export function isPaymentStatus(v: unknown): v is PaymentStatusCode {
  return typeof v === 'string' && (PAYMENT_STATUSES as readonly string[]).includes(v);
}
export function isPaymentMethod(v: unknown): v is PaymentMethodCode {
  return typeof v === 'string' && (PAYMENT_METHODS as readonly string[]).includes(v);
}

export function orderStatusMeta(code: string | null | undefined): Meta {
  return isOrderStatus(code) ? ORDER_STATUS_META[code] : { label: code || 'Không rõ', tone: 'neutral', hint: '' };
}
export function paymentStatusMeta(code: string | null | undefined): Meta {
  return isPaymentStatus(code) ? PAYMENT_STATUS_META[code] : { label: code || 'Không rõ', tone: 'neutral', hint: '' };
}
export function paymentMethodLabel(code: string | null | undefined): string {
  return isPaymentMethod(code) ? PAYMENT_METHOD_LABELS[code] : code || '—';
}
export function orderEventLabel(type: string | null | undefined): string {
  return (type && ORDER_EVENT_LABELS[type]) || type || 'Cập nhật';
}

/* ───────────── Order status transitions (admin) ───────────── */

/** Position in the normal flow. CANCELLED sits outside the flow. */
const FLOW_RANK: Record<OrderStatusCode, number> = {
  PENDING: 0,
  CONFIRMED: 1,
  PACKING: 2,
  SHIPPED: 3,
  DELIVERED: 4,
  RETURNED: 5,
  CANCELLED: -1,
};

export type TransitionKind = 'same' | 'forward' | 'backward' | 'cancel' | 'reopen';

export interface AdminTransition {
  allowed: boolean;
  kind: TransitionKind;
  /** Show a confirmation dialog first. */
  needsConfirm: boolean;
  /** A written reason is required. */
  needsReason: boolean;
  /**
   * Stock effect. Stock is held by every order that is not CANCELLED (same rule as the
   * customer flow: placing an order takes stock, cancelling gives it back).
   */
  stock: 'restore' | 'take' | 'none';
  /** Plain-language explanation for the confirmation dialog. */
  message: string;
}

/**
 * Admin may move an order to ANY status. Cancelling, going backwards and reopening a
 * cancelled order need a confirmation and a reason.
 */
export function describeAdminTransition(from: OrderStatusCode, to: OrderStatusCode): AdminTransition {
  const toLabel = ORDER_STATUS_META[to].label;
  const fromLabel = ORDER_STATUS_META[from].label;
  if (from === to) {
    return {
      allowed: false,
      kind: 'same',
      needsConfirm: false,
      needsReason: false,
      stock: 'none',
      message: `Đơn đang ở trạng thái "${toLabel}"`,
    };
  }
  if (to === 'CANCELLED') {
    return {
      allowed: true,
      kind: 'cancel',
      needsConfirm: true,
      needsReason: true,
      stock: 'restore',
      message: `Đơn sẽ chuyển từ "${fromLabel}" sang "Đã hủy" và số lượng sản phẩm được trả lại kho.`,
    };
  }
  if (from === 'CANCELLED') {
    return {
      allowed: true,
      kind: 'reopen',
      needsConfirm: true,
      needsReason: true,
      stock: 'take',
      message: `Mở lại đơn đã hủy sang "${toLabel}". Hệ thống sẽ trừ lại kho; nếu không đủ hàng thì không thể mở lại.`,
    };
  }
  if (FLOW_RANK[to] < FLOW_RANK[from]) {
    return {
      allowed: true,
      kind: 'backward',
      needsConfirm: true,
      needsReason: true,
      stock: 'none',
      message: `Đơn sẽ lùi từ "${fromLabel}" về "${toLabel}". Khách hàng sẽ thấy trạng thái mới.`,
    };
  }
  return {
    allowed: true,
    kind: 'forward',
    needsConfirm: false,
    needsReason: false,
    stock: 'none',
    message: `Chuyển đơn sang "${toLabel}"`,
  };
}

/** Next step in the normal flow — used for the one-click primary button. */
export function nextOrderStatus(from: OrderStatusCode): OrderStatusCode | null {
  const flow: OrderStatusCode[] = ['PENDING', 'CONFIRMED', 'PACKING', 'SHIPPED', 'DELIVERED'];
  const i = flow.indexOf(from);
  return i >= 0 && i < flow.length - 1 ? flow[i + 1] : null;
}

export interface PaymentChange {
  allowed: boolean;
  needsConfirm: boolean;
  needsReason: boolean;
  message: string;
}

/** Payment status is free to change; leaving PAID or marking a refund needs a reason. */
export function describePaymentChange(from: PaymentStatusCode, to: PaymentStatusCode): PaymentChange {
  const toLabel = PAYMENT_STATUS_META[to].label;
  if (from === to) return { allowed: false, needsConfirm: false, needsReason: false, message: `Thanh toán đang là "${toLabel}"` };
  const risky = from === 'PAID' || to === 'REFUNDED' || to === 'FAILED';
  return {
    allowed: true,
    needsConfirm: risky,
    needsReason: risky,
    message: `Đổi thanh toán từ "${PAYMENT_STATUS_META[from].label}" sang "${toLabel}".`,
  };
}

/* ───────────── Manual order (admin creates) ───────────── */

export interface ManualOrderLine {
  productId: string;
  variantId?: string | null;
  quantity: number;
  unitPrice: number;
  /** Known stock when the line was picked, for an early warning. */
  stock?: number;
  hasVariants?: boolean;
}

export interface ManualOrderInput {
  customerId?: string | null;
  name: string;
  phone: string;
  email?: string;
  address: string;
  lines: ManualOrderLine[];
  shippingFee: number;
  discount: number;
  paymentMethod: string;
  paymentStatus: string;
  status: string;
  note?: string;
}

export type ManualOrderErrors = Partial<
  Record<
    | 'name'
    | 'phone'
    | 'email'
    | 'address'
    | 'lines'
    | 'shippingFee'
    | 'discount'
    | 'paymentMethod'
    | 'paymentStatus'
    | 'status'
    | 'note',
    string
  >
> & {
  lineErrors?: Record<number, string>;
};

export function computeOrderTotals(lines: { quantity: number; unitPrice: number }[], shippingFee: number, discount: number) {
  const subtotal = lines.reduce((s, l) => s + Math.max(0, Math.round(l.unitPrice)) * Math.max(0, Math.round(l.quantity)), 0);
  const ship = Math.max(0, Math.round(shippingFee || 0));
  const disc = Math.min(Math.max(0, Math.round(discount || 0)), subtotal + ship);
  return { subtotal, shipping: ship, discount: disc, total: subtotal + ship - disc };
}

const PHONE_RE = /^(0|\+84)\d{9,10}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function normalizePhone(v: string) {
  return v.replace(/[\s.\-()]/g, '');
}

export function validateManualOrder(input: ManualOrderInput): ManualOrderErrors {
  const e: ManualOrderErrors = {};
  if (!input.name?.trim()) e.name = 'Nhập tên người nhận';
  else if (input.name.trim().length > 120) e.name = 'Tên tối đa 120 ký tự';
  const phone = normalizePhone(input.phone ?? '');
  if (!phone) e.phone = 'Nhập số điện thoại';
  else if (!PHONE_RE.test(phone)) e.phone = 'Số điện thoại gồm 10 số, bắt đầu bằng 0 (ví dụ 0912345678)';
  if (input.email?.trim() && !EMAIL_RE.test(input.email.trim())) e.email = 'Email chưa đúng dạng, ví dụ ten@gmail.com';
  if (!input.address?.trim()) e.address = 'Nhập địa chỉ giao hàng (ghi "Nhận tại cửa hàng" nếu khách lấy trực tiếp)';
  else if (input.address.trim().length > 500) e.address = 'Địa chỉ tối đa 500 ký tự';
  if (!input.lines?.length) e.lines = 'Thêm ít nhất một sản phẩm';
  const lineErrors: Record<number, string> = {};
  const seen = new Set<string>();
  (input.lines ?? []).forEach((l, i) => {
    const key = `${l.productId}:${l.variantId ?? ''}`;
    if (l.hasVariants && !l.variantId) lineErrors[i] = 'Chọn phiên bản cho sản phẩm này';
    else if (!Number.isInteger(l.quantity) || l.quantity < 1) lineErrors[i] = 'Số lượng phải từ 1 trở lên';
    else if (l.quantity > 999) lineErrors[i] = 'Số lượng tối đa 999';
    else if (l.stock != null && l.quantity > l.stock) lineErrors[i] = `Chỉ còn ${l.stock} trong kho`;
    else if (!Number.isFinite(l.unitPrice) || l.unitPrice < 0) lineErrors[i] = 'Đơn giá không hợp lệ';
    else if (seen.has(key)) lineErrors[i] = 'Sản phẩm này đã có ở dòng trên, hãy tăng số lượng';
    seen.add(key);
  });
  if (Object.keys(lineErrors).length) {
    e.lineErrors = lineErrors;
    e.lines ??= 'Kiểm tra lại các dòng sản phẩm được đánh dấu';
  }
  if (!Number.isFinite(input.shippingFee) || input.shippingFee < 0) e.shippingFee = 'Phí giao hàng không được âm';
  if (!Number.isFinite(input.discount) || input.discount < 0) e.discount = 'Giảm giá không được âm';
  else {
    const { subtotal, shipping } = computeOrderTotals(input.lines ?? [], input.shippingFee, 0);
    if (input.discount > subtotal + shipping) e.discount = 'Giảm giá không được lớn hơn tiền hàng cộng phí giao';
  }
  if (!isPaymentMethod(input.paymentMethod)) e.paymentMethod = 'Chọn cách thanh toán';
  if (!isPaymentStatus(input.paymentStatus)) e.paymentStatus = 'Chọn tình trạng thanh toán';
  if (!isOrderStatus(input.status) || input.status === 'CANCELLED') e.status = 'Chọn trạng thái ban đầu của đơn';
  if ((input.note ?? '').length > 1000) e.note = 'Ghi chú tối đa 1000 ký tự';
  return e;
}

export function hasErrors(e: ManualOrderErrors) {
  return Object.keys(e).length > 0;
}

/* ───────────── CSV export ───────────── */

export interface CsvOrderRow {
  orderNumber: string;
  createdAt: string | number | Date;
  customerName: string;
  customerPhone?: string | null;
  customerEmail?: string | null;
  address?: string | null;
  total: number;
  status: string;
  paymentStatus: string;
  paymentMethod?: string | null;
}

function csvCell(v: unknown) {
  const s = v == null ? '' : String(v);
  // Guard against spreadsheet formula injection.
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return /[",\n\r;]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

function fmtDate(v: string | number | Date) {
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return '';
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** CSV with BOM so Excel opens Vietnamese text correctly. */
export function ordersToCsv(rows: CsvOrderRow[]): string {
  const header = [
    'Mã đơn',
    'Ngày đặt',
    'Khách hàng',
    'Điện thoại',
    'Email',
    'Địa chỉ',
    'Tổng tiền (đ)',
    'Trạng thái đơn',
    'Thanh toán',
    'Cách thanh toán',
  ];
  const lines = rows.map((r) =>
    [
      r.orderNumber,
      fmtDate(r.createdAt),
      r.customerName,
      r.customerPhone,
      r.customerEmail,
      r.address,
      r.total,
      orderStatusMeta(r.status).label,
      paymentStatusMeta(r.paymentStatus).label,
      paymentMethodLabel(r.paymentMethod),
    ]
      .map(csvCell)
      .join(','),
  );
  return '﻿' + [header.join(','), ...lines].join('\r\n');
}
