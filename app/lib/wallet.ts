import type { StatusTone } from '~/components/ui/status-badge';
import { findBank, OTHER_BANK_CODE } from '~/lib/vn-banks';

/** Shared client-side helpers for the VCA wallet UI. */

export const formatVnd = (n: number | null | undefined) => `${new Intl.NumberFormat('vi-VN').format(Number(n) || 0)} ₫`;

export const TOPUP_STATUS_META: Record<string, { label: string; tone: StatusTone }> = {
  PENDING: { label: 'Chờ chuyển khoản', tone: 'warning' },
  AWAITING_VERIFY: { label: 'Chờ xác nhận', tone: 'info' },
  APPROVED: { label: 'Đã cộng ví', tone: 'success' },
  REJECTED: { label: 'Bị từ chối', tone: 'danger' },
  CANCELLED: { label: 'Đã hủy', tone: 'neutral' },
};

export const WALLET_TX_TYPE_LABEL: Record<string, string> = {
  TOPUP: 'Nạp ví',
  PACK_OPEN: 'Mở túi mù',
  SHOP_ORDER: 'Thanh toán đơn hàng',
  GRADING_FEE: 'Phí thẩm định',
  DELIVERY_FEE: 'Phí giao thẻ',
  REFUND: 'Hoàn tiền',
  ADJUSTMENT: 'Điều chỉnh',
};

export interface PaymentAccountLike {
  bankCode: string;
  bankName: string;
  accountNo: string;
  accountName: string;
  qrImageUrl?: string | null;
}

/**
 * QR source for a transfer. An admin-uploaded QR image wins (customer must type the content manually);
 * otherwise a VietQR image with amount + transfer content pre-filled.
 */
/**
 * QR the customer scans. For a bank on the VietQR list we always generate it (img.vietqr.io): the bank
 * app then fills in amount and transfer content, so the admin can tell who paid. An uploaded image is
 * only the fallback for banks VietQR cannot address ("Ngân hàng khác").
 */
export function buildTransferQr(account: PaymentAccountLike, amount: number, content: string) {
  const vietQr = findBank(account.bankCode) && account.bankCode !== OTHER_BANK_CODE;
  if (!vietQr && account.qrImageUrl) return { src: account.qrImageUrl, prefilled: false };
  const info = content ? `&addInfo=${encodeURIComponent(content)}` : '';
  const src =
    `https://img.vietqr.io/image/${encodeURIComponent(account.bankCode)}-${encodeURIComponent(account.accountNo)}-compact.png` +
    `?amount=${Math.floor(amount)}${info}&accountName=${encodeURIComponent(account.accountName)}`;
  return { src, prefilled: true };
}

/**
 * A top-up created while "Nội dung chuyển khoản theo cú pháp" was ON stores "PREFIX CODE" and the customer
 * must transfer with exactly that text. Created while OFF it stores the bare code (reference only):
 * the customer may write anything and the admin matches the transfer by hand.
 */
export function isTransferContentRequired(topup: { code: string; transferContent: string }) {
  return topup.transferContent.trim() !== topup.code.trim();
}

// ─── Wallet settings (admin → Thanh toán VietQR) ──────────────────────────────

export type WalletConfigInput = {
  topupMin: string;
  topupMax: string;
  topupPrefix: string;
  requireContent: boolean;
};
export type WalletConfigErrors = Partial<Record<keyof WalletConfigInput, string>>;

function intLoose(v: unknown): number | null {
  const s = String(v ?? '').replace(/[.\s,]/g, '');
  if (!/^-?\d+$/.test(s)) return null;
  return Number(s);
}

export function validateWalletConfig(input: WalletConfigInput): { updates: Record<string, string>; errors: WalletConfigErrors } {
  const errors: WalletConfigErrors = {};
  const min = intLoose(input.topupMin);
  const max = intLoose(input.topupMax);
  if (min === null || min < 1_000) errors.topupMin = 'Nạp tối thiểu phải là số nguyên từ 1.000 ₫';
  if (max === null || max > 1_000_000_000) errors.topupMax = 'Nạp tối đa phải là số nguyên, không quá 1.000.000.000 ₫';
  else if (min !== null && max <= min) errors.topupMax = 'Nạp tối đa phải lớn hơn nạp tối thiểu';
  const prefix = String(input.topupPrefix ?? '')
    .trim()
    .toUpperCase();
  if (!/^[A-Z0-9]{2,8}$/.test(prefix)) errors.topupPrefix = 'Tiền tố gồm 2–8 chữ in hoa hoặc số, không dấu cách (VD: VCA)';
  return {
    errors,
    updates: {
      'wallet.topup_min': String(min),
      'wallet.topup_max': String(max),
      'wallet.topup_prefix': prefix,
      'wallet.require_transfer_content': String(!!input.requireContent),
    },
  };
}

/** Transfer-content prefix that marks a credit entered by an admin (no bank transfer to match). */
export const MANUAL_CREDIT_PREFIX = 'ADMIN';
