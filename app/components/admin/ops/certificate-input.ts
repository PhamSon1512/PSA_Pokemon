/** Certificate (graded card) form: shared client + server validation. Pure module. */

export const CERT_STATUSES = ['PENDING', 'APPROVED', 'ACTIVE', 'INACTIVE'] as const;
export type CertStatus = (typeof CERT_STATUSES)[number];

export const CERT_STATUS_META: Record<
  CertStatus,
  { label: string; tone: 'success' | 'warning' | 'info' | 'neutral'; hint: string }
> = {
  PENDING: { label: 'Chờ duyệt', tone: 'warning', hint: 'Đang kiểm tra thông tin' },
  APPROVED: { label: 'Đã duyệt', tone: 'info', hint: 'Thông tin đã được duyệt' },
  ACTIVE: { label: 'Đang hiệu lực', tone: 'success', hint: 'Chứng nhận hợp lệ' },
  INACTIVE: { label: 'Ngừng hiệu lực', tone: 'neutral', hint: 'Chứng nhận không còn hiệu lực' },
};

export type CertificateInput = {
  certNumber: string;
  cardName: string;
  status: CertStatus;
  itemGrade: string;
  labelType: string;
  year: string;
  brandTitle: string;
  subject: string;
  cardNumber: string;
  category: string;
  varietyPedigree: string;
  reverseCertBarcode: string;
  psaEstimate: string;
  psaPopulation: string;
  psaPopHigher: string;
  frontImage: string | null;
  backImage: string | null;
};

export const EMPTY_CERTIFICATE: CertificateInput = {
  certNumber: '',
  cardName: '',
  status: 'ACTIVE',
  itemGrade: '',
  labelType: '',
  year: '',
  brandTitle: '',
  subject: '',
  cardNumber: '',
  category: '',
  varietyPedigree: '',
  reverseCertBarcode: '',
  psaEstimate: '',
  psaPopulation: '',
  psaPopHigher: '',
  frontImage: null,
  backImage: null,
};

export type CertificateErrors = Partial<Record<keyof CertificateInput, string>>;

/** Spaces and a leading # are ignored: " #1356 1818 " → "13561818". */
export function normalizeCertNumber(v: string) {
  return String(v ?? '')
    .replace(/^\s*#/, '')
    .replace(/\s+/g, '')
    .toUpperCase();
}

function parseCount(v: string): number | null | 'invalid' {
  const s = String(v ?? '').replace(/[.,\s]/g, '');
  if (!s) return null;
  if (!/^\d+$/.test(s)) return 'invalid';
  const n = Number(s);
  return n > 100_000_000 ? 'invalid' : n;
}

/** Validates and converts the form into DB values. */
export function validateCertificate(input: Partial<CertificateInput>) {
  const errors: CertificateErrors = {};
  const certNumber = normalizeCertNumber(input.certNumber ?? '');
  if (!certNumber) errors.certNumber = 'Nhập số chứng nhận (in trên nhãn), ví dụ 135618180';
  else if (!/^[A-Z0-9-]{4,30}$/.test(certNumber)) errors.certNumber = 'Số chứng nhận gồm 4–30 ký tự chữ, số hoặc dấu gạch ngang';
  const cardName = (input.cardName ?? '').trim();
  if (!cardName) errors.cardName = 'Nhập tên thẻ, ví dụ "Charizard Holo"';
  else if (cardName.length > 200) errors.cardName = 'Tên thẻ tối đa 200 ký tự';
  const status = (CERT_STATUSES as readonly string[]).includes(String(input.status)) ? (input.status as CertStatus) : null;
  if (!status) errors.status = 'Chọn trạng thái chứng nhận';
  const year = (input.year ?? '').trim();
  if (year && !/^\d{4}$/.test(year)) errors.year = 'Năm gồm 4 chữ số, ví dụ 1999';
  const pop = parseCount(input.psaPopulation ?? '');
  if (pop === 'invalid') errors.psaPopulation = 'Nhập số nguyên không âm, ví dụ 120';
  const popHigher = parseCount(input.psaPopHigher ?? '');
  if (popHigher === 'invalid') errors.psaPopHigher = 'Nhập số nguyên không âm, ví dụ 3';

  const t = (v?: string | null) => (v ?? '').trim() || null;
  const values = {
    certNumber,
    cardName,
    status: status ?? 'PENDING',
    itemGrade: t(input.itemGrade),
    labelType: t(input.labelType),
    year: year || null,
    brandTitle: t(input.brandTitle),
    subject: t(input.subject),
    cardNumber: t(input.cardNumber),
    category: t(input.category),
    varietyPedigree: t(input.varietyPedigree),
    reverseCertBarcode: t(input.reverseCertBarcode),
    psaEstimate: t(input.psaEstimate),
    psaPopulation: pop === 'invalid' ? null : pop,
    psaPopHigher: popHigher === 'invalid' ? null : popHigher,
    frontImage: t(input.frontImage),
    backImage: t(input.backImage),
  };
  return { errors, values };
}
