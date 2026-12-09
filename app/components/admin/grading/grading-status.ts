/**
 * Grading (thẩm định) — status vocabulary and pure rules shared by the admin screens and the server.
 * Client-safe: no server imports.
 */
import type { StatusTone } from '~/components/ui/status-badge';

export const GRADING_STATUSES = [
  'DRAFT',
  'SUBMITTED',
  'AWAITING_CARDS',
  'RECEIVED',
  'IN_REVIEW',
  'GRADED',
  'CERTIFIED',
  'RETURNING',
  'COMPLETED',
  'NEEDS_INFO',
  'REJECTED',
  'CANCELLED',
] as const;

export type GradingStatusCode = (typeof GRADING_STATUSES)[number];

/** Main flow, in order. NEEDS_INFO / REJECTED / CANCELLED sit outside it. */
export const GRADING_FLOW: GradingStatusCode[] = [
  'DRAFT',
  'SUBMITTED',
  'AWAITING_CARDS',
  'RECEIVED',
  'IN_REVIEW',
  'GRADED',
  'CERTIFIED',
  'RETURNING',
  'COMPLETED',
];

const META: Record<GradingStatusCode, { label: string; tone: StatusTone; hint: string }> = {
  DRAFT: { label: 'Nháp', tone: 'neutral', hint: 'Hồ sơ chưa gửi, còn thêm/sửa thẻ được' },
  SUBMITTED: { label: 'Mới gửi', tone: 'info', hint: 'Khách vừa gửi yêu cầu, chờ tiếp nhận' },
  AWAITING_CARDS: { label: 'Chờ khách gửi thẻ', tone: 'warning', hint: 'Đã tiếp nhận, chờ thẻ về cửa hàng' },
  RECEIVED: { label: 'Đã nhận thẻ', tone: 'info', hint: 'Thẻ đã về, bắt đầu tính hạn xử lý' },
  IN_REVIEW: { label: 'Đang thẩm định', tone: 'info', hint: 'Chuyên viên đang kiểm tra và chấm điểm' },
  GRADED: { label: 'Đã chấm điểm', tone: 'info', hint: 'Đủ điểm, chờ cấp chứng nhận' },
  CERTIFIED: { label: 'Đã cấp chứng nhận', tone: 'success', hint: 'Mã chứng nhận đã tra cứu công khai được' },
  RETURNING: { label: 'Đang gửi trả thẻ', tone: 'warning', hint: 'Thẻ đang trên đường về khách' },
  COMPLETED: { label: 'Hoàn tất', tone: 'success', hint: 'Khách đã nhận lại thẻ' },
  NEEDS_INFO: { label: 'Cần bổ sung thông tin', tone: 'warning', hint: 'Đang chờ khách bổ sung' },
  REJECTED: { label: 'Từ chối', tone: 'danger', hint: 'Cửa hàng từ chối thẩm định' },
  CANCELLED: { label: 'Đã huỷ', tone: 'danger', hint: 'Hồ sơ đã huỷ' },
};

export function gradingStatusLabel(s: string) {
  return META[s as GradingStatusCode]?.label ?? s;
}
export function gradingStatusTone(s: string): StatusTone {
  return META[s as GradingStatusCode]?.tone ?? 'neutral';
}
export function gradingStatusHint(s: string) {
  return META[s as GradingStatusCode]?.hint ?? '';
}

/** Statuses after which the SLA no longer matters. */
export const GRADING_CLOSED: GradingStatusCode[] = ['CERTIFIED', 'RETURNING', 'COMPLETED', 'CANCELLED', 'REJECTED'];
const TERMINAL: string[] = ['CANCELLED', 'REJECTED'];

/** Going back along the main flow, or re-opening a cancelled/rejected file. */
export function isBackwardMove(from: string, to: string) {
  if (from === to) return false;
  if (to === 'NEEDS_INFO' || TERMINAL.includes(to)) return false;
  if (TERMINAL.includes(from)) return true;
  const a = GRADING_FLOW.indexOf(from as GradingStatusCode);
  const b = GRADING_FLOW.indexOf(to as GradingStatusCode);
  return a >= 0 && b >= 0 && b < a;
}

/** Backward moves, cancel and reject must carry a reason. */
export function noteRequiredFor(from: string, to: string) {
  if (from === to) return false;
  return TERMINAL.includes(to) || isBackwardMove(from, to);
}

/** The one obvious next step of the main flow (for the primary button). */
export function nextGradingStep(s: string): GradingStatusCode | null {
  const i = GRADING_FLOW.indexOf(s as GradingStatusCode);
  if (i < 0 || i >= GRADING_FLOW.length - 1) return null;
  return GRADING_FLOW[i + 1]!;
}

/** Verb labels for the primary "next step" button. */
export const NEXT_STEP_LABEL: Partial<Record<GradingStatusCode, string>> = {
  SUBMITTED: 'Gửi hồ sơ',
  AWAITING_CARDS: 'Tiếp nhận — chờ khách gửi thẻ',
  RECEIVED: 'Xác nhận đã nhận thẻ',
  IN_REVIEW: 'Bắt đầu thẩm định',
  GRADED: 'Hoàn tất chấm điểm',
  CERTIFIED: 'Cấp chứng nhận',
  RETURNING: 'Gửi trả thẻ cho khách',
  COMPLETED: 'Hoàn tất hồ sơ',
};

export const SERVICE_LEVELS = [
  { value: 'STANDARD', label: 'Tiêu chuẩn' },
  { value: 'EXPRESS', label: 'Nhanh' },
  { value: 'SUPER_EXPRESS', label: 'Siêu tốc' },
] as const;
export type ServiceLevel = (typeof SERVICE_LEVELS)[number]['value'];
export function serviceLevelLabel(v: string | null | undefined) {
  return SERVICE_LEVELS.find((l) => l.value === v)?.label ?? 'Tiêu chuẩn';
}

export const GRADE_OPTIONS = [
  'GEM MT 10',
  'MINT 9',
  'NM-MT 8',
  'NM 7',
  'EX-MT 6',
  'EX 5',
  'VG-EX 4',
  'VG 3',
  'GOOD 2',
  'PR 1',
  'AUTHENTIC',
];

export const CARD_LANGUAGES = [
  { value: 'Japanese', label: 'Tiếng Nhật' },
  { value: 'English', label: 'Tiếng Anh' },
  { value: 'Korean', label: 'Tiếng Hàn' },
  { value: 'Chinese', label: 'Tiếng Trung' },
  { value: 'Vietnamese', label: 'Tiếng Việt' },
];

/** Event codes written to grading_events → Vietnamese for the timeline. */
export function gradingEventLabel(eventType: string) {
  const map: Record<string, string> = {
    submitted: 'Hồ sơ được gửi',
    created_by_admin: 'Quản trị viên tạo hồ sơ thay khách',
    edited: 'Cập nhật thông tin hồ sơ',
    fee_set: 'Cập nhật phí thẩm định',
    grade_set: 'Chấm điểm thẻ',
    certified: 'Cấp chứng nhận',
    deleted: 'Xoá hồ sơ',
  };
  if (map[eventType]) return map[eventType];
  const status = eventType.toUpperCase();
  if ((GRADING_STATUSES as readonly string[]).includes(status)) return `Chuyển sang “${gradingStatusLabel(status)}”`;
  return eventType;
}

/* ───────────── Draft validation (client + server) ───────────── */

export type SubmissionItemDraft = {
  id?: string;
  cardName: string;
  setName: string;
  cardNumber?: string | null;
  language?: string | null;
  year?: string | null;
  rarity?: string | null;
  conditionNotes?: string | null;
  frontImageKey?: string | null;
  backImageKey?: string | null;
};

export type SubmissionDraft = {
  userId: string;
  contactName: string;
  contactPhone: string;
  contactEmail?: string | null;
  shippingAddress: string;
  customerNote?: string | null;
  notes?: string | null;
  serviceLevel?: string;
  serviceFee?: number | null;
  feePaid?: boolean;
  trackingCode?: string | null;
  initialStatus?: 'DRAFT' | 'SUBMITTED' | 'AWAITING_CARDS' | 'RECEIVED';
  items: SubmissionItemDraft[];
};

export const MAX_ITEMS = 20;

export function normalizePhone(v: string) {
  return v.replace(/[\s.\-()]/g, '');
}

export function validateSubmissionDraft(d: SubmissionDraft): Record<string, string> {
  const e: Record<string, string> = {};
  if (!d.userId) e.userId = 'Chọn khách hàng gửi thẻ';
  if (!d.contactName?.trim()) e.contactName = 'Nhập tên người liên hệ';
  const phone = normalizePhone(d.contactPhone ?? '');
  if (!phone) e.contactPhone = 'Nhập số điện thoại';
  else if (!/^(\+?84|0)\d{8,10}$/.test(phone)) e.contactPhone = 'Số điện thoại gồm 10 số, ví dụ 0901 234 567';
  if (d.contactEmail && d.contactEmail.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.contactEmail.trim())) {
    e.contactEmail = 'Email chưa đúng, ví dụ ten@gmail.com';
  }
  if (!d.shippingAddress?.trim()) e.shippingAddress = 'Nhập địa chỉ gửi trả thẻ';
  if (d.serviceFee != null && (d.serviceFee < 0 || !Number.isFinite(d.serviceFee))) e.serviceFee = 'Phí không được âm';
  if (!d.items || d.items.length === 0) e.items = 'Thêm ít nhất 1 thẻ cần thẩm định';
  else if (d.items.length > MAX_ITEMS) e.items = `Mỗi hồ sơ tối đa ${MAX_ITEMS} thẻ`;
  d.items?.forEach((it, i) => {
    if (!it.cardName?.trim()) e[`items.${i}.cardName`] = 'Nhập tên thẻ';
    if (!it.setName?.trim()) e[`items.${i}.setName`] = 'Nhập tên bộ (set)';
  });
  return e;
}

/** Coerce untrusted JSON from a form post into a SubmissionDraft (unknown keys dropped). */
export function parseSubmissionDraft(raw: unknown): SubmissionDraft {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const str = (v: unknown, max = 500) => (typeof v === 'string' ? v.slice(0, max) : '');
  const fee = typeof o.serviceFee === 'number' && Number.isFinite(o.serviceFee) ? Math.round(o.serviceFee) : null;
  const level = SERVICE_LEVELS.some((l) => l.value === o.serviceLevel) ? String(o.serviceLevel) : 'STANDARD';
  const initial = ['DRAFT', 'SUBMITTED', 'AWAITING_CARDS', 'RECEIVED'].includes(String(o.initialStatus))
    ? (o.initialStatus as SubmissionDraft['initialStatus'])
    : 'SUBMITTED';
  const items = Array.isArray(o.items) ? o.items.slice(0, MAX_ITEMS + 1) : [];
  return {
    userId: str(o.userId, 64),
    contactName: str(o.contactName, 120),
    contactPhone: str(o.contactPhone, 30),
    contactEmail: str(o.contactEmail, 160) || null,
    shippingAddress: str(o.shippingAddress, 300),
    customerNote: str(o.customerNote, 500) || null,
    notes: str(o.notes, 1000) || null,
    serviceLevel: level,
    serviceFee: fee,
    feePaid: o.feePaid === true,
    trackingCode: str(o.trackingCode, 80) || null,
    initialStatus: initial,
    items: items.map((x) => {
      const it = (x && typeof x === 'object' ? x : {}) as Record<string, unknown>;
      return {
        id: str(it.id, 64) || undefined,
        cardName: str(it.cardName, 160),
        setName: str(it.setName, 160),
        cardNumber: str(it.cardNumber, 40) || null,
        language: str(it.language, 30) || 'Japanese',
        year: str(it.year, 4) || null,
        rarity: str(it.rarity, 40) || null,
        conditionNotes: str(it.conditionNotes, 300) || null,
        frontImageKey: str(it.frontImageKey, 500) || null,
        backImageKey: str(it.backImageKey, 500) || null,
      };
    }),
  };
}
