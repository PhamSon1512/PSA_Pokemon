import { describe, expect, it } from 'vitest';
import { findBank, OTHER_BANK_CODE, validatePaymentAccount, VN_BANKS } from '~/lib/vn-banks';

const OK = {
  bankCode: 'MB',
  bankName: '',
  accountNo: '0123456789',
  accountName: 'NGUYEN VAN A',
  qrImageUrl: '/api/media/files/qr.png',
  note: '',
};

describe('VN_BANKS', () => {
  it('mỗi ngân hàng có logo https tĩnh và mã không trùng', () => {
    expect(VN_BANKS.length).toBeGreaterThan(50);
    for (const b of VN_BANKS) expect(b.logo).toMatch(/^https:\/\/cdn\.vietqr\.io\/img\/.+\.png$/);
    expect(new Set(VN_BANKS.map((b) => b.code)).size).toBe(VN_BANKS.length);
    expect(findBank('VCB')?.name).toBe('Vietcombank');
  });
});

describe('validatePaymentAccount', () => {
  it('hợp lệ: tên ngân hàng lấy theo danh sách', () => {
    const r = validatePaymentAccount(OK);
    expect(r.errors).toEqual({});
    expect(r.value.bankName).toBe(findBank('MB')!.name);
  });
  it('ngân hàng VietQR: ảnh QR không bắt buộc, nhưng nếu có thì phải hợp lệ', () => {
    expect(validatePaymentAccount({ ...OK, qrImageUrl: '' }).errors).toEqual({});
    expect(validatePaymentAccount({ ...OK, qrImageUrl: null }).errors).toEqual({});
    expect(validatePaymentAccount({ ...OK, qrImageUrl: 'javascript:alert(1)' }).errors.qrImageUrl).toBeTruthy();
  });
  it('ngân hàng khác: bắt buộc ảnh QR', () => {
    const other = { ...OK, bankCode: OTHER_BANK_CODE, bankName: 'Ngân hàng ABC' };
    expect(validatePaymentAccount({ ...other, qrImageUrl: '' }).errors.qrImageUrl).toBeTruthy();
  });
  it('ngân hàng khác: phải nhập tên', () => {
    expect(validatePaymentAccount({ ...OK, bankCode: OTHER_BANK_CODE, bankName: ' ' }).errors.bankName).toBeTruthy();
    const r = validatePaymentAccount({ ...OK, bankCode: OTHER_BANK_CODE, bankName: 'Ngân hàng ABC' });
    expect(r.errors).toEqual({});
    expect(r.value.bankName).toBe('Ngân hàng ABC');
  });
  it('mã ngân hàng lạ bị từ chối', () => {
    expect(validatePaymentAccount({ ...OK, bankCode: 'XYZ' }).errors.bankCode).toBeTruthy();
    expect(validatePaymentAccount({ ...OK, bankCode: '' }).errors.bankCode).toBeTruthy();
  });
  it('số tài khoản và tên chủ tài khoản', () => {
    expect(validatePaymentAccount({ ...OK, accountNo: '12' }).errors.accountNo).toBeTruthy();
    expect(validatePaymentAccount({ ...OK, accountNo: '012 345 6789' }).value.accountNo).toBe('0123456789');
    expect(validatePaymentAccount({ ...OK, accountName: '' }).errors.accountName).toBeTruthy();
    expect(validatePaymentAccount({ ...OK, accountName: 'Nguyễn Văn Á' }).value.accountName).toBe('NGUYEN VAN A');
  });
});
