import type { GeneralSettingsInput } from '~/lib/general-settings';
import { describe, expect, it } from 'vitest';
import { filledSocials, normalizePhone, validateGeneralSettings } from '~/lib/general-settings';

const OK: GeneralSettingsInput = {
  name: 'VCA TCG',
  tagline: '',
  description: '',
  logoUrl: '',
  email: 'support@vca.vn',
  address: '',
  social: { facebook: '', zalo: '', messenger: '', tiktok: '', youtube: '', instagram: '', telegram: '', hotline: '' },
};

describe('validateGeneralSettings', () => {
  it('hợp lệ ra đúng khoá settings', () => {
    const r = validateGeneralSettings({
      ...OK,
      social: { ...OK.social, facebook: 'https://facebook.com/vca', hotline: '0901 234 567' },
    });
    expect(r.errors).toEqual({});
    expect(r.updates['site.name']).toBe('VCA TCG');
    expect(r.updates['social.facebook']).toBe('https://facebook.com/vca');
    expect(r.updates['social.hotline']).toBe('0901 234 567');
    expect(r.updates['social.tiktok']).toBe('');
  });
  it('tên thương hiệu và email bắt buộc', () => {
    expect(validateGeneralSettings({ ...OK, name: ' ' }).errors.name).toBeTruthy();
    expect(validateGeneralSettings({ ...OK, email: '' }).errors.email).toBeTruthy();
  });
  it('link mạng xã hội chỉ nhận https', () => {
    for (const bad of ['http://facebook.com/a', 'javascript:alert(1)', 'facebook.com/a', 'https://']) {
      expect(
        validateGeneralSettings({ ...OK, social: { ...OK.social, facebook: bad } }).errors['social.facebook'],
        bad,
      ).toBeTruthy();
    }
  });
  it('số điện thoại Việt Nam', () => {
    expect(validateGeneralSettings({ ...OK, social: { ...OK.social, hotline: '123' } }).errors['social.hotline']).toBeTruthy();
    expect(validateGeneralSettings({ ...OK, social: { ...OK.social, hotline: '+84 901 234 567' } }).errors).toEqual({});
    expect(validateGeneralSettings({ ...OK, social: { ...OK.social, hotline: '1900 6868' } }).errors).toEqual({});
  });
  it('email và logo', () => {
    expect(validateGeneralSettings({ ...OK, email: 'abc' }).errors.email).toBeTruthy();
    expect(validateGeneralSettings({ ...OK, logoUrl: 'javascript:x' }).errors.logoUrl).toBeTruthy();
  });
});

describe('filledSocials', () => {
  it('chỉ trả về kênh đã nhập, đúng thứ tự', () => {
    const list = filledSocials({ ...OK.social, zalo: 'https://zalo.me/1', hotline: '0901234567' });
    expect(list.map((s) => s.key)).toEqual(['zalo', 'hotline']);
    expect(list[1].href).toBe('tel:0901234567');
  });
  it('bỏ qua link không an toàn', () => {
    expect(filledSocials({ ...OK.social, facebook: 'javascript:alert(1)' })).toEqual([]);
  });
  it('normalizePhone', () => {
    expect(normalizePhone('+84 901.234.567')).toBe('+84901234567');
  });
});
