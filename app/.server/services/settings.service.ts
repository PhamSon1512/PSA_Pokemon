import type { DrizzleDb } from '../db';
import type { SocialLinks } from '~/lib/general-settings';
import type { SiteContent } from '~/lib/site-content';
import { eq } from 'drizzle-orm';
import { EMPTY_SOCIAL, SOCIAL_KEYS } from '~/lib/general-settings';
import { DEFAULT_CONTENT, parseContent } from '~/lib/site-content';
import { settings } from '~/models';
import { ValidationError } from '../errors';

// ─── Types ────────────────────────────────────────────────────────────────────

export type SettingItem = {
  key: string;
  value: string | null;
  group: string;
  updatedAt: Date | null;
};

export type SiteSettings = {
  site: {
    name: string;
    tagline: string;
    description: string;
    logoUrl: string;
    heroTitle: string;
    heroSubtitle: string;
    domain: string;
  };
  footer: {
    phone: string;
    email: string;
    address: string;
    facebook: string;
    zalo: string;
    youtube: string;
  };
  chat: {
    zalo: { enabled: boolean; url: string };
    messenger: { enabled: boolean; url: string };
  };
  grading: {
    slaDays: number;
  };
  testimonials: {
    minRating: number;
  };
  /**
   * Contact channels (admin → Cài đặt chung). Blank = hidden on the public site
   * (floating contact icons + footer). Source of truth: `social.*` keys.
   */
  social: SocialLinks;
  /** Feature flags — superadmin only (spec 5.4 §1). Off = really blocked (menu, pages, API). */
  features: SiteFeatures;
  /** Editable copy (admin → Nội dung website). Blank/broken values fall back to defaults. */
  content: SiteContent;
};

export type XmasMode = 'auto' | 'on' | 'off';
export type SiteFeatures = { shop: boolean; grading: boolean; mysteryOpen: boolean; xmas: XmasMode };

/**
 * Technical keys only the superadmin may write (system page). Admin's settings PATCH is refused
 * when it carries any of these. Wallet keys (wallet.*) are business settings on the admin
 * "Thanh toán VietQR" page, so they are NOT listed here.
 */
export const SYSTEM_SETTING_KEYS = [
  'site.domain',
  'mystery.delivery_fee',
  'mystery.delivery_min_cards',
  'grading.sla_days',
] as const;

export function isSystemSettingKey(key: string): boolean {
  return key.startsWith('features.') || (SYSTEM_SETTING_KEYS as readonly string[]).includes(key);
}

function flag(v: string | undefined, fallback: boolean): boolean {
  if (v === 'true') return true;
  if (v === 'false') return false;
  return fallback;
}

export const DEFAULT_SITE_SETTINGS: SiteSettings = {
  site: {
    name: 'VCA TCG',
    tagline: 'Mystery Card Club · Sưu tầm thẻ Pokémon TCG',
    description: 'Nền tảng xác thực, thẩm định và giao dịch thẻ sưu tầm tại Việt Nam.',
    logoUrl: '',
    heroTitle: 'VCA TCG — Xác thực giá trị. Nâng tầm bộ sưu tập.',
    heroSubtitle: 'Thẩm định minh bạch, giao dịch an toàn và bảo chứng uy tín cho mọi bộ sưu tập thẻ.',
    domain: 'https://cardvault.vn',
  },
  footer: {
    phone: '',
    email: 'support@cardvault.vn',
    address: 'Hà Nội, Việt Nam',
    facebook: '',
    zalo: '',
    youtube: '',
  },
  chat: {
    zalo: { enabled: false, url: '' },
    messenger: { enabled: false, url: '' },
  },
  grading: {
    slaDays: 7,
  },
  testimonials: {
    minRating: 1,
  },
  social: EMPTY_SOCIAL,
  features: { shop: true, grading: true, mysteryOpen: true, xmas: 'auto' },
  content: DEFAULT_CONTENT,
};

// ─── In-memory Cache ──────────────────────────────────────────────────────────

let _settingsCache: Record<string, string> | null = null;
let _settingsLoadedAt = 0;
const SETTINGS_TTL = 60 * 1000; // 60s TTL

export function invalidateSettingsCache(): void {
  _settingsCache = null;
  _settingsLoadedAt = 0;
}

/**
 * Get autoload=1 settings with in-memory TTL caching
 */
export async function getAutoloadSettings(db: DrizzleDb): Promise<Record<string, string>> {
  if (_settingsCache && Date.now() - _settingsLoadedAt < SETTINGS_TTL) {
    return _settingsCache;
  }
  const rows = await db.select().from(settings).where(eq(settings.autoload, true));
  _settingsCache = Object.fromEntries(rows.filter((r) => r.value !== null).map((r) => [r.key, r.value!]));
  _settingsLoadedAt = Date.now();
  return _settingsCache;
}

// ─── Service functions ───────────────────────────────────────────────────────

/**
 * Get all settings as a flat key-value map
 */
export async function getAllSettings(db: DrizzleDb): Promise<Record<string, string>> {
  const rows = await db.select().from(settings);
  return rows.reduce(
    (acc, row) => {
      if (row.value !== null) acc[row.key] = row.value;
      return acc;
    },
    {} as Record<string, string>,
  );
}

/**
 * Get settings filtered by group (e.g. 'site', 'footer', 'chat', 'grading')
 */
export async function getSettingsByGroup(db: DrizzleDb, group: string): Promise<Record<string, string>> {
  const rows = await db.select().from(settings).where(eq(settings.group, group));
  return rows.reduce(
    (acc, row) => {
      if (row.value !== null) acc[row.key] = row.value;
      return acc;
    },
    {} as Record<string, string>,
  );
}

/**
 * Get a single setting value
 */
export async function getSetting(db: DrizzleDb, key: string): Promise<string | null> {
  const row = await db
    .select()
    .from(settings)
    .where(eq(settings.key, key))
    .limit(1)
    .then((r) => r[0]);
  return row?.value ?? null;
}

/**
 * Set (upsert) a setting value
 */
export async function setSetting(db: DrizzleDb, key: string, value: string, group = 'general', autoload = true): Promise<void> {
  await db
    .insert(settings)
    .values({ key, value, group, autoload, updatedAt: new Date() })
    .onConflictDoUpdate({
      target: settings.key,
      set: { value, updatedAt: new Date() },
    });
  invalidateSettingsCache();
}

/**
 * Parse flat key-value pairs into structured SiteSettings
 */
export function parseSiteSettings(raw: Record<string, string>): SiteSettings {
  return {
    site: {
      name: raw['site.name'] ?? raw.siteName ?? DEFAULT_SITE_SETTINGS.site.name,
      tagline: raw['site.tagline'] ?? DEFAULT_SITE_SETTINGS.site.tagline,
      description: raw['site.description'] ?? raw.siteDescription ?? DEFAULT_SITE_SETTINGS.site.description,
      logoUrl: raw['site.logoUrl'] ?? DEFAULT_SITE_SETTINGS.site.logoUrl,
      heroTitle: raw['site.heroTitle'] ?? DEFAULT_SITE_SETTINGS.site.heroTitle,
      heroSubtitle: raw['site.heroSubtitle'] ?? DEFAULT_SITE_SETTINGS.site.heroSubtitle,
      domain: raw['site.domain'] ?? raw.siteUrl ?? DEFAULT_SITE_SETTINGS.site.domain,
    },
    footer: {
      phone: raw['footer.phone'] ?? DEFAULT_SITE_SETTINGS.footer.phone,
      email: raw['footer.email'] ?? raw.adminEmail ?? DEFAULT_SITE_SETTINGS.footer.email,
      address: raw['footer.address'] ?? DEFAULT_SITE_SETTINGS.footer.address,
      facebook: raw['footer.facebook'] ?? DEFAULT_SITE_SETTINGS.footer.facebook,
      zalo: raw['footer.zalo'] ?? DEFAULT_SITE_SETTINGS.footer.zalo,
      youtube: raw['footer.youtube'] ?? DEFAULT_SITE_SETTINGS.footer.youtube,
    },
    chat: {
      zalo: {
        enabled: raw['chat.zalo.enabled'] === 'true',
        url: raw['chat.zalo.url'] ?? DEFAULT_SITE_SETTINGS.chat.zalo.url,
      },
      messenger: {
        enabled: raw['chat.messenger.enabled'] === 'true',
        url: raw['chat.messenger.url'] ?? DEFAULT_SITE_SETTINGS.chat.messenger.url,
      },
    },
    grading: {
      slaDays: parseInt(raw['grading.sla_days'] ?? '7', 10) || 7,
    },
    testimonials: {
      minRating: parseInt(raw['testimonials.min_rating'] ?? '1', 10) || 1,
    },
    social: parseSocial(raw),
    features: {
      shop: flag(raw['features.shop'], true),
      grading: flag(raw['features.grading'], true),
      mysteryOpen: flag(raw['features.mystery_open'], true),
      xmas: (['auto', 'on', 'off'] as const).find((m) => m === raw['features.xmas']) ?? 'auto',
    },
    content: parseContent(raw),
  };
}

/**
 * `social.*` keys win (blank = hidden). A key that was never saved falls back to the older
 * footer.* / chat.* keys so existing sites keep their links until the admin saves once.
 */
function parseSocial(raw: Record<string, string>): SocialLinks {
  const legacy: Partial<SocialLinks> = {
    facebook: raw['footer.facebook'],
    zalo: raw['footer.zalo'] || (raw['chat.zalo.enabled'] === 'true' ? raw['chat.zalo.url'] : ''),
    messenger: raw['chat.messenger.enabled'] === 'true' ? raw['chat.messenger.url'] : '',
    youtube: raw['footer.youtube'],
    hotline: raw['footer.phone'],
  };
  const out = { ...EMPTY_SOCIAL };
  for (const k of SOCIAL_KEYS) {
    const v = raw[`social.${k}`];
    out[k] = String((v !== undefined ? v : legacy[k]) ?? '').trim();
  }
  return out;
}

/**
 * Get all settings merged into structured SiteSettings
 */
export async function getSiteSettings(db: DrizzleDb): Promise<SiteSettings> {
  const raw = await getAllSettings(db);
  return parseSiteSettings(raw);
}

/**
 * Bulk upsert settings from flat key-value record
 */
const SETTING_PREFIXES = [
  'site',
  'footer',
  'chat',
  'grading',
  'testimonials',
  'features',
  'content',
  'wallet',
  'mystery',
  'social',
  'payment',
] as const;
const SETTING_KEY_RE = new RegExp(`^(${SETTING_PREFIXES.join('|')})[.][a-zA-Z0-9_.-]{1,80}$`);
const MAX_SETTING_VALUE = 100_000;

/** Only known setting groups may be written, so a forged request can't plant arbitrary keys. */
export function isAllowedSettingKey(key: string): boolean {
  return SETTING_KEY_RE.test(key);
}

export async function updateSettingsMap(db: DrizzleDb, updates: Record<string, string | number | boolean>): Promise<void> {
  const entries = Object.entries(updates).filter(([, v]) => v !== undefined && v !== null);
  const bad = entries.find(([k, v]) => !isAllowedSettingKey(k) || String(v).length > MAX_SETTING_VALUE);
  if (bad) {
    throw new ValidationError(`Khoá cấu hình không hợp lệ hoặc giá trị quá dài: ${bad[0].slice(0, 80)}`, 'VALIDATION_FAILED');
  }
  for (const [key, value] of entries) {
    let group = 'general';
    if (key.startsWith('site.')) group = 'site';
    else if (key.startsWith('footer.')) group = 'footer';
    else if (key.startsWith('chat.')) group = 'chat';
    else if (key.startsWith('grading.')) group = 'grading';
    else if (key.startsWith('testimonials.')) group = 'testimonials';
    else if (key.startsWith('features.')) group = 'features';
    else if (key.startsWith('content.')) group = 'content';
    else if (key.startsWith('wallet.')) group = 'wallet';
    else if (key.startsWith('mystery.')) group = 'mystery';
    else if (key.startsWith('social.')) group = 'social';
    else if (key.startsWith('payment.')) group = 'payment';

    await setSetting(db, key, String(value), group, true);
  }
  invalidateSettingsCache();
}
