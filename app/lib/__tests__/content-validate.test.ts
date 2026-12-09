import { describe, expect, it } from 'vitest';
import {
  CONTENT_REQUIRED,
  contentToSettings,
  DEFAULT_CONTENT,
  isSafeImageUrl,
  isSafeLink,
  parseContent,
  validateContent,
} from '~/lib/site-content';

describe('validateContent — ô bắt buộc', () => {
  it('ô bắt buộc để trống thì báo lỗi', () => {
    const blank = {
      ...DEFAULT_CONTENT,
      heroTitle: '  ',
      heroLede: '',
      trustTitle: '',
      footerAbout: '',
      copyright: '',
      seoDescription: '',
    };
    const { errors } = validateContent(blank);
    for (const k of ['heroTitle', 'heroLede', 'trustTitle', 'footerAbout', 'copyright', 'seoDescription']) {
      expect(errors[k], k).toBeTruthy();
    }
  });
  it('dòng dải trên cùng, cam kết, cột và link không được trống', () => {
    const blank = {
      ...DEFAULT_CONTENT,
      topbarRight: ['', 'B'] as [string, string],
      trust: [{ title: '', body: '' }],
      footerColumns: [{ title: '', links: [{ label: '', href: '' }] }],
    };
    const { errors } = validateContent(blank);
    expect(errors['topbarRight.0']).toBeTruthy();
    expect(errors['topbarRight.1']).toBeUndefined();
    expect(errors['trust.0.title']).toBeTruthy();
    expect(errors['trust.0.body']).toBeTruthy();
    expect(errors['footerColumns.0.title']).toBeTruthy();
    expect(errors['footerColumns.0.links.0.label']).toBeTruthy();
    expect(errors['footerColumns.0.links.0.href']).toBeTruthy();
  });
  it('ô không bắt buộc để trống vẫn hợp lệ', () => {
    const c = { ...DEFAULT_CONTENT, heroEyebrow: '', heroTitleAccent: '', trustEyebrow: '', trustIntro: '', disclaimer: '' };
    expect(validateContent(c).errors).toEqual({});
  });
  it('CONTENT_REQUIRED liệt kê đúng các ô bắt buộc', () => {
    expect(CONTENT_REQUIRED.has('heroTitle')).toBe(true);
    expect(CONTENT_REQUIRED.has('heroEyebrow')).toBe(false);
  });
});

describe('isSafeLink', () => {
  it('chỉ nhận / hoặc https://', () => {
    expect(isSafeLink('/products')).toBe(true);
    expect(isSafeLink('https://a.vn')).toBe(true);
    expect(isSafeLink('javascript:alert(1)')).toBe(false);
    expect(isSafeLink('http://a.vn')).toBe(false);
    expect(isSafeLink('//evil.com')).toBe(false);
    expect(isSafeLink(' JavaScript:alert(1)')).toBe(false);
  });
});

describe('isSafeImageUrl', () => {
  it('nhận đường dẫn nội bộ và http(s), chặn scheme khác', () => {
    expect(isSafeImageUrl('')).toBe(true);
    expect(isSafeImageUrl('/hero.webp')).toBe(true);
    expect(isSafeImageUrl('http://localhost:5173/api/media/files/a.webp')).toBe(true);
    expect(isSafeImageUrl('data:image/svg+xml,<svg onload=alert(1)>')).toBe(false);
    expect(isSafeImageUrl('javascript:alert(1)')).toBe(false);
  });
});

describe('parseContent', () => {
  it('ô trống trả về chữ mặc định', () => {
    expect(parseContent({ 'content.hero_title': '' }).heroTitle).toBe(DEFAULT_CONTENT.heroTitle);
    expect(parseContent({ 'content.hero_title': '   ' }).heroTitle).toBe(DEFAULT_CONTENT.heroTitle);
    expect(parseContent({ 'content.hero_title': 'Mùa mới' }).heroTitle).toBe('Mùa mới');
  });

  it('JSON hỏng trả về mặc định', () => {
    expect(parseContent({ 'content.footer_columns': '{oops' }).footerColumns).toEqual(DEFAULT_CONTENT.footerColumns);
    expect(parseContent({ 'content.trust': '[1,2]' }).trust).toEqual(DEFAULT_CONTENT.trust);
  });

  it('link không an toàn trong JSON bị loại khi đọc', () => {
    const cols = JSON.stringify([
      {
        title: 'A',
        links: [
          { label: 'x', href: 'javascript:alert(1)' },
          { label: 'y', href: '/y' },
        ],
      },
    ]);
    const parsed = parseContent({ 'content.footer_columns': cols });
    expect(parsed.footerColumns[0].links).toEqual([{ label: 'y', href: '/y' }]);
  });

  it('round-trip qua contentToSettings giữ nguyên', () => {
    const c = { ...DEFAULT_CONTENT, heroTitle: 'Tiêu đề mới', topbarRight: ['A', 'B'] as [string, string] };
    expect(parseContent(contentToSettings(c))).toEqual(c);
  });
});

describe('validateContent', () => {
  it('báo lỗi link không an toàn và chữ quá dài', () => {
    const bad = {
      ...DEFAULT_CONTENT,
      heroTitle: 'x'.repeat(200),
      footerColumns: [{ title: 'A', links: [{ label: 'x', href: 'http://a.vn' }] }, ...DEFAULT_CONTENT.footerColumns.slice(1)],
    };
    const { errors } = validateContent(bad);
    expect(errors.heroTitle).toBeTruthy();
    expect(errors['footerColumns.0.links.0.href']).toBeTruthy();
  });

  it('giới hạn số mục', () => {
    const many = { ...DEFAULT_CONTENT, trust: Array.from({ length: 5 }, () => ({ title: 'a', body: 'b' })) };
    expect(validateContent(many).errors.trust).toBeTruthy();
  });

  it('nội dung mặc định hợp lệ', () => {
    expect(validateContent(DEFAULT_CONTENT).errors).toEqual({});
  });
});
