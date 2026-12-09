/**
 * Superadmin system page: form fields ↔ settings keys, with validation shared by client and server.
 * Wallet top-up settings live on the admin "Thanh toán VietQR" page (see validateWalletConfig in ~/lib/wallet).
 */
export type SystemConfigInput = {
  domain: string;
  deliveryFee: string;
  deliveryMinCards: string;
  slaDays: string;
  shop: boolean;
  grading: boolean;
  mysteryOpen: boolean;
  xmas: string;
};

export type SystemConfigErrors = Partial<Record<keyof SystemConfigInput, string>>;

/** Integer parse that tolerates "30.000", "30 000", "30,000". */
export function parseIntLoose(v: unknown): number | null {
  const s = String(v ?? '').replace(/[.\s,]/g, '');
  if (!/^-?\d+$/.test(s)) return null;
  return Number(s);
}

export function validateSystemConfig(input: SystemConfigInput): { updates: Record<string, string>; errors: SystemConfigErrors } {
  const errors: SystemConfigErrors = {};
  const domain = String(input.domain ?? '')
    .trim()
    .replace(/\/+$/, '');
  if (!domain) errors.domain = 'Nhập tên miền chính, ví dụ https://vcatcg.vn';
  else if (!/^https:\/\/[a-z0-9.-]+\.[a-z]{2,}(:\d+)?$/i.test(domain)) errors.domain = 'Tên miền phải dạng https://ten-mien.vn';

  const fee = parseIntLoose(input.deliveryFee);
  if (fee === null || fee < 0 || fee > 10_000_000) errors.deliveryFee = 'Phí giao phải là số nguyên từ 0 đến 10.000.000 ₫';
  const minCards = parseIntLoose(input.deliveryMinCards);
  if (minCards === null || minCards < 1 || minCards > 100) errors.deliveryMinCards = 'Số thẻ tối thiểu từ 1 đến 100';
  const sla = parseIntLoose(input.slaDays);
  if (sla === null || sla < 1 || sla > 60) errors.slaDays = 'Thời gian cam kết từ 1 đến 60 ngày';

  if (!['auto', 'on', 'off'].includes(input.xmas)) errors.xmas = 'Chế độ Noel không hợp lệ';

  const updates: Record<string, string> = {
    'site.domain': domain,
    'mystery.delivery_fee': String(fee),
    'mystery.delivery_min_cards': String(minCards),
    'grading.sla_days': String(sla),
    'features.shop': String(!!input.shop),
    'features.grading': String(!!input.grading),
    'features.mystery_open': String(!!input.mysteryOpen),
    'features.xmas': input.xmas,
  };
  return { updates, errors };
}
