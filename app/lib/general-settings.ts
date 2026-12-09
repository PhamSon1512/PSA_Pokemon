/**
 * Admin → Cài đặt chung: brand, contact and social channels. Pure module shared by the page (client
 * validation + preview), the server action and the public layout (floating contact icons + footer).
 */

export const SOCIAL_KEYS = ['facebook', 'zalo', 'messenger', 'tiktok', 'youtube', 'instagram', 'telegram', 'hotline'] as const;
export type SocialKey = (typeof SOCIAL_KEYS)[number];
export type SocialLinks = Record<SocialKey, string>;

export const EMPTY_SOCIAL: SocialLinks = {
  facebook: '',
  zalo: '',
  messenger: '',
  tiktok: '',
  youtube: '',
  instagram: '',
  telegram: '',
  hotline: '',
};

/** Label + example shown in the admin form; also the accessible name on the public site. */
export const SOCIAL_META: Record<SocialKey, { label: string; placeholder: string; publicLabel: string }> = {
  facebook: { label: 'Facebook', placeholder: 'https://facebook.com/ten-trang', publicLabel: 'Fanpage Facebook' },
  zalo: { label: 'Zalo', placeholder: 'https://zalo.me/0901234567', publicLabel: 'Chat Zalo' },
  messenger: { label: 'Messenger', placeholder: 'https://m.me/ten-trang', publicLabel: 'Nhắn Messenger' },
  tiktok: { label: 'TikTok', placeholder: 'https://www.tiktok.com/@ten-kenh', publicLabel: 'Kênh TikTok' },
  youtube: { label: 'YouTube', placeholder: 'https://youtube.com/@ten-kenh', publicLabel: 'Kênh YouTube' },
  instagram: { label: 'Instagram', placeholder: 'https://instagram.com/ten-tai-khoan', publicLabel: 'Instagram' },
  telegram: { label: 'Telegram', placeholder: 'https://t.me/ten-nhom', publicLabel: 'Telegram' },
  hotline: { label: 'Hotline', placeholder: '0901 234 567', publicLabel: 'Gọi hotline' },
};

export type GeneralSettingsInput = {
  name: string;
  tagline: string;
  description: string;
  logoUrl: string;
  email: string;
  address: string;
  social: SocialLinks;
};

export type GeneralSettingsErrors = Partial<Record<Exclude<keyof GeneralSettingsInput, 'social'> | `social.${SocialKey}`, string>>;

export const GENERAL_LIMITS = { name: 60, tagline: 120, description: 300, address: 200, url: 300 } as const;

/** https://host/… only (no http, no other scheme, needs a host with a dot). */
export function isHttpsUrl(v: string): boolean {
  return /^https:\/\/[a-z0-9-]+(\.[a-z0-9-]+)+(:\d+)?(\/[^\s]*)?$/i.test(String(v ?? '').trim());
}

export function normalizePhone(v: string): string {
  return String(v ?? '').replace(/[\s.\-()]/g, '');
}

/** Vietnamese numbers: 0xxxxxxxxx (10 digits), +84xxxxxxxxx, or 1800/1900 hotlines (8–10 digits). */
export function isVnPhone(v: string): boolean {
  const p = normalizePhone(v);
  return /^(0\d{9}|\+84\d{9}|1[89]00\d{4,6})$/.test(p);
}

function isSafeImage(v: string) {
  return v === '' || (v.startsWith('/') && !v.startsWith('//')) || /^https?:\/\/[^\s]+$/i.test(v);
}

export function validateGeneralSettings(input: GeneralSettingsInput): {
  updates: Record<string, string>;
  errors: GeneralSettingsErrors;
} {
  const errors: GeneralSettingsErrors = {};
  const t = (v: unknown) => String(v ?? '').trim();
  const name = t(input.name);
  const tagline = t(input.tagline);
  const description = t(input.description);
  const logoUrl = t(input.logoUrl);
  const email = t(input.email);
  const address = t(input.address);

  if (!name) errors.name = 'Nhập tên thương hiệu, ví dụ "VCA TCG"';
  else if (name.length > GENERAL_LIMITS.name) errors.name = `Tối đa ${GENERAL_LIMITS.name} ký tự`;
  if (tagline.length > GENERAL_LIMITS.tagline) errors.tagline = `Tối đa ${GENERAL_LIMITS.tagline} ký tự`;
  if (description.length > GENERAL_LIMITS.description) errors.description = `Tối đa ${GENERAL_LIMITS.description} ký tự`;
  if (address.length > GENERAL_LIMITS.address) errors.address = `Tối đa ${GENERAL_LIMITS.address} ký tự`;
  if (!isSafeImage(logoUrl) || logoUrl.length > 500) errors.logoUrl = 'Logo không hợp lệ, vui lòng tải lại ảnh';
  if (!email) errors.email = 'Nhập email hỗ trợ khách hàng';
  else if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) errors.email = 'Email chưa đúng dạng, ví dụ hotro@vcatcg.vn';

  const social = { ...EMPTY_SOCIAL };
  for (const k of SOCIAL_KEYS) {
    const v = t(input.social?.[k]);
    social[k] = v;
    if (!v) continue;
    if (k === 'hotline') {
      if (!isVnPhone(v)) errors['social.hotline'] = 'Số điện thoại chưa đúng, ví dụ 0901 234 567 hoặc 1900 6868';
    } else if (v.length > GENERAL_LIMITS.url) errors[`social.${k}`] = `Tối đa ${GENERAL_LIMITS.url} ký tự`;
    else if (!isHttpsUrl(v)) errors[`social.${k}`] = `Link phải bắt đầu bằng https://, ví dụ ${SOCIAL_META[k].placeholder}`;
  }

  const updates: Record<string, string> = {
    'site.name': name,
    'site.tagline': tagline,
    'site.description': description,
    'site.logoUrl': logoUrl,
    'footer.email': email,
    'footer.address': address,
  };
  for (const k of SOCIAL_KEYS) updates[`social.${k}`] = social[k];
  return { updates, errors };
}

export type FilledSocial = { key: SocialKey; href: string; label: string };

/** Channels the admin filled in (and that are safe to link), in display order. */
export function filledSocials(social: Partial<SocialLinks> | null | undefined): FilledSocial[] {
  const out: FilledSocial[] = [];
  for (const k of SOCIAL_KEYS) {
    const v = String(social?.[k] ?? '').trim();
    if (!v) continue;
    if (k === 'hotline') {
      if (isVnPhone(v)) out.push({ key: k, href: `tel:${normalizePhone(v)}`, label: SOCIAL_META[k].publicLabel });
    } else if (isHttpsUrl(v)) out.push({ key: k, href: v, label: SOCIAL_META[k].publicLabel });
  }
  return out;
}
