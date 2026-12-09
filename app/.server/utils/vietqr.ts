export function buildVietQrUrl(opts: {
  bankCode: string;
  accountNo: string;
  accountName: string;
  amount: number;
  addInfo: string;
  template?: 'compact' | 'compact2' | 'qr_only' | 'print';
}): string {
  const { bankCode, accountNo, template = 'compact2', amount, addInfo, accountName } = opts;
  const cleanBank = encodeURIComponent(bankCode.trim());
  const cleanAccount = encodeURIComponent(accountNo.trim());
  const base = `https://img.vietqr.io/image/${cleanBank}-${cleanAccount}-${template}.png`;
  const params = new URLSearchParams({
    amount: String(Math.max(0, Math.round(amount))),
    addInfo,
    accountName,
  });
  return `${base}?${params.toString()}`;
}
