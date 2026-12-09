import { describe, expect, it } from 'vitest';
import { buildTransferQr, isTransferContentRequired, validateWalletConfig } from '~/lib/wallet';

const OK = { topupMin: '10000', topupMax: '50000000', topupPrefix: 'VCA', requireContent: true };

describe('validateWalletConfig', () => {
  it('hợp lệ ra đúng khoá settings', () => {
    const r = validateWalletConfig(OK);
    expect(r.errors).toEqual({});
    expect(r.updates).toEqual({
      'wallet.topup_min': '10000',
      'wallet.topup_max': '50000000',
      'wallet.topup_prefix': 'VCA',
      'wallet.require_transfer_content': 'true',
    });
  });
  it('hạn mức nạp: min < max, số nguyên dương, chấp nhận dấu chấm ngăn cách', () => {
    expect(validateWalletConfig({ ...OK, topupMin: '60000000' }).errors.topupMax).toBeTruthy();
    expect(validateWalletConfig({ ...OK, topupMin: '-5' }).errors.topupMin).toBeTruthy();
    expect(validateWalletConfig({ ...OK, topupMin: 'abc' }).errors.topupMin).toBeTruthy();
    expect(validateWalletConfig({ ...OK, topupMin: '' }).errors.topupMin).toBeTruthy();
    expect(validateWalletConfig({ ...OK, topupMin: '20.000' }).updates['wallet.topup_min']).toBe('20000');
  });
  it('tiền tố 2–8 chữ in hoa/số, tự in hoa', () => {
    expect(validateWalletConfig({ ...OK, topupPrefix: 'v c' }).errors.topupPrefix).toBeTruthy();
    expect(validateWalletConfig({ ...OK, topupPrefix: 'vca1' }).updates['wallet.topup_prefix']).toBe('VCA1');
  });
  it('tắt cú pháp thì ghi false', () => {
    expect(validateWalletConfig({ ...OK, requireContent: false }).updates['wallet.require_transfer_content']).toBe('false');
  });
});

describe('isTransferContentRequired', () => {
  it('nội dung có tiền tố = bắt buộc; chỉ mã = tự do', () => {
    expect(isTransferContentRequired({ code: 'NAPABCDEFG', transferContent: 'VCA NAPABCDEFG' })).toBe(true);
    expect(isTransferContentRequired({ code: 'NAPABCDEFG', transferContent: 'NAPABCDEFG' })).toBe(false);
  });
});

describe('buildTransferQr', () => {
  const acc = { bankCode: 'MB', bankName: 'MB', accountNo: '123', accountName: 'A' };
  it('nội dung rỗng thì không điền addInfo', () => {
    expect(buildTransferQr(acc, 100000, '').src).not.toContain('addInfo');
    expect(buildTransferQr(acc, 100000, 'VCA NAP1').src).toContain('addInfo=VCA%20NAP1');
  });
  it('ngân hàng VietQR luôn sinh mã điền sẵn nội dung, kể cả khi admin đã tải ảnh QR', () => {
    const r = buildTransferQr({ ...acc, qrImageUrl: '/api/media/files/qr.png' }, 250000, 'VCA NAP2');
    expect(r.prefilled).toBe(true);
    expect(r.src).toMatch(/^https:\/\/img\.vietqr\.io\/image\/MB-123-/);
    expect(r.src).toContain('amount=250000');
    expect(r.src).toContain('addInfo=VCA%20NAP2');
  });
  it('ngân hàng ngoài danh sách VietQR dùng ảnh admin tải lên', () => {
    const r = buildTransferQr({ ...acc, bankCode: 'KHAC', qrImageUrl: '/api/media/files/qr.png' }, 250000, 'VCA NAP2');
    expect(r).toEqual({ src: '/api/media/files/qr.png', prefilled: false });
  });
});
