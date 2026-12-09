import { describe, expect, it } from 'vitest';
import { DEFAULT_CONTENT } from '~/lib/site-content';
import { isSystemSettingKey, parseSiteSettings } from '../services/settings.service';

describe('parseSiteSettings → social', () => {
  it('khoá social.* được dùng, để trống nghĩa là ẩn', () => {
    const s = parseSiteSettings({ 'social.facebook': 'https://fb.com/a', 'social.zalo': '', 'footer.zalo': 'https://zalo.me/old' });
    expect(s.social.facebook).toBe('https://fb.com/a');
    expect(s.social.zalo).toBe('');
  });
  it('chưa có social.* thì đọc khoá cũ (footer.*, chat.*)', () => {
    const s = parseSiteSettings({
      'footer.facebook': 'https://fb.com/old',
      'chat.messenger.enabled': 'true',
      'chat.messenger.url': 'https://m.me/x',
      'footer.phone': '0901234567',
    });
    expect(s.social.facebook).toBe('https://fb.com/old');
    expect(s.social.messenger).toBe('https://m.me/x');
    expect(s.social.hotline).toBe('0901234567');
    expect(s.social.tiktok).toBe('');
  });
});

describe('khoá hệ thống', () => {
  it('khoá ví không còn chỉ dành cho superadmin', () => {
    expect(isSystemSettingKey('wallet.topup_min')).toBe(false);
    expect(isSystemSettingKey('wallet.require_transfer_content')).toBe(false);
    expect(isSystemSettingKey('site.domain')).toBe(true);
    expect(isSystemSettingKey('features.shop')).toBe(true);
  });
});

describe('parseSiteSettings → content', () => {
  it('content.hero_title rỗng thì dùng chữ mặc định', () => {
    expect(parseSiteSettings({ 'content.hero_title': '' }).content.heroTitle).toBe(DEFAULT_CONTENT.heroTitle);
  });
  it('JSON hỏng ở content.footer_columns thì dùng mặc định', () => {
    expect(parseSiteSettings({ 'content.footer_columns': 'not json' }).content.footerColumns).toEqual(
      DEFAULT_CONTENT.footerColumns,
    );
  });
  it('giá trị đã lưu được dùng', () => {
    expect(parseSiteSettings({ 'content.hero_lede': 'Mô tả mới' }).content.heroLede).toBe('Mô tả mới');
  });
  it('features mặc định bật / auto', () => {
    expect(parseSiteSettings({}).features).toEqual({ shop: true, grading: true, mysteryOpen: true, xmas: 'auto' });
    expect(parseSiteSettings({ 'features.shop': 'false', 'features.xmas': 'off' }).features.shop).toBe(false);
  });
});
