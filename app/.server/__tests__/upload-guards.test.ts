import { describe, expect, it } from 'vitest';
import { sniffImageType, verifyImage } from '../image-sniff';
import { isAllowedSettingKey } from '../services/settings.service';

const bytes = (...xs: (number | string)[]) =>
  new Uint8Array(xs.flatMap((x) => (typeof x === 'string' ? [...x].map((ch) => ch.charCodeAt(0)) : [x])));

describe('sniffImageType', () => {
  it('detects real image signatures', () => {
    expect(sniffImageType(bytes(0xff, 0xd8, 0xff, 0xe0))).toBe('image/jpeg');
    expect(sniffImageType(bytes(0x89, 'PNG', 0x0d, 0x0a, 0x1a, 0x0a))).toBe('image/png');
    expect(sniffImageType(bytes('GIF89a'))).toBe('image/gif');
    expect(sniffImageType(bytes('RIFF', 0, 0, 0, 0, 'WEBP'))).toBe('image/webp');
    expect(sniffImageType(bytes(0, 0, 0, 0x1c, 'ftyp', 'avif'))).toBe('image/avif');
  });

  it('rejects HTML or SVG renamed as an image', () => {
    expect(sniffImageType(bytes('<html><script>'))).toBeNull();
    expect(sniffImageType(bytes('<svg xmlns='))).toBeNull();
  });

  it('verifyImage enforces the allow-list and returns a safe extension', () => {
    const gif = bytes('GIF89a', 0, 0).buffer;
    expect(verifyImage(gif, ['image/png'])).toBeNull();
    expect(verifyImage(gif, new Set(['image/gif']))).toEqual({ type: 'image/gif', ext: 'gif' });
  });
});

describe('isAllowedSettingKey', () => {
  it('accepts known groups only', () => {
    expect(isAllowedSettingKey('content.hero_lede')).toBe(true);
    expect(isAllowedSettingKey('wallet.min_topup')).toBe(true);
    expect(isAllowedSettingKey('evil.key')).toBe(false);
    expect(isAllowedSettingKey('site')).toBe(false);
    expect(isAllowedSettingKey('site.' + 'x'.repeat(200))).toBe(false);
  });
});

describe('staffActionFor', () => {
  it('maps page writes to the permission they need', async () => {
    const { staffActionFor } = await import('../admin-access');
    expect(staffActionFor('/admin/products', 'POST', 'delete')).toBe('delete');
    expect(staffActionFor('/admin/products', 'POST', 'bulk-delete')).toBe('delete');
    expect(staffActionFor('/admin/products', 'DELETE', null)).toBe('delete');
    expect(staffActionFor('/admin/products/new', 'POST', 'save')).toBe('create');
    expect(staffActionFor('/admin/blog', 'POST', 'create')).toBe('create');
    expect(staffActionFor('/admin/orders', 'POST', 'status')).toBe('update');
    expect(staffActionFor('/admin/wallet-topups', 'POST', 'approve')).toBe('update');
    expect(staffActionFor('/admin/users', 'POST', 'undelete-note')).toBe('update');
  });
});
