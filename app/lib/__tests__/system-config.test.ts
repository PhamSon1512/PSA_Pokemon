import { describe, expect, it } from 'vitest';
import { validateSystemConfig } from '~/lib/system-config';

const OK = {
  domain: 'https://vcatcg.vn',
  deliveryFee: '30000',
  deliveryMinCards: '1',
  slaDays: '7',
  shop: true,
  grading: true,
  mysteryOpen: false,
  xmas: 'auto',
};

describe('validateSystemConfig', () => {
  it('cấu hình hợp lệ ra đúng khoá settings', () => {
    const r = validateSystemConfig(OK);
    expect(r.errors).toEqual({});
    expect(r.updates['features.mystery_open']).toBe('false');
    expect(r.updates['features.xmas']).toBe('auto');
    expect(r.updates['site.domain']).toBe('https://vcatcg.vn');
    expect(r.updates['mystery.delivery_fee']).toBe('30000');
  });

  it('không còn ghi khoá ví (đã chuyển sang trang Thanh toán VietQR)', () => {
    const keys = Object.keys(validateSystemConfig(OK).updates);
    expect(keys.some((k) => k.startsWith('wallet.'))).toBe(false);
  });

  it('domain phải là https', () => {
    expect(validateSystemConfig({ ...OK, domain: 'http://a.vn' }).errors.domain).toBeTruthy();
    expect(validateSystemConfig({ ...OK, domain: 'javascript:alert(1)' }).errors.domain).toBeTruthy();
  });

  it('xmas chỉ nhận auto/on/off', () => {
    expect(validateSystemConfig({ ...OK, xmas: 'maybe' }).errors.xmas).toBeTruthy();
  });

  it('SLA 1–60 ngày, số thẻ tối thiểu 1–100, phí 0–10 triệu', () => {
    expect(validateSystemConfig({ ...OK, slaDays: '0' }).errors.slaDays).toBeTruthy();
    expect(validateSystemConfig({ ...OK, deliveryMinCards: '101' }).errors.deliveryMinCards).toBeTruthy();
    expect(validateSystemConfig({ ...OK, deliveryFee: '-1' }).errors.deliveryFee).toBeTruthy();
    expect(validateSystemConfig({ ...OK, deliveryFee: '30.000' }).updates['mystery.delivery_fee']).toBe('30000');
  });

  it('ô bắt buộc để trống thì báo lỗi', () => {
    const e = validateSystemConfig({ ...OK, domain: '', slaDays: '', deliveryFee: '' }).errors;
    expect(e.domain).toBeTruthy();
    expect(e.slaDays).toBeTruthy();
    expect(e.deliveryFee).toBeTruthy();
  });
});
