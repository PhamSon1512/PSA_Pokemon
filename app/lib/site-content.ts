/**
 * Editable website copy (admin → Nội dung website). Pure module shared by server and client.
 * Everything is plain text: the public pages render it as text nodes, never as HTML.
 * A blank or broken value always falls back to the default copy below.
 */

export type ContentLink = { label: string; href: string };
export type FooterColumn = { title: string; links: ContentLink[] };
export type TrustItem = { title: string; body: string };

export type SiteContent = {
  topbarRight: [string, string];
  heroEyebrow: string;
  heroTitle: string;
  heroTitleAccent: string;
  heroLede: string;
  heroImageUrl: string;
  trustEyebrow: string;
  trustTitle: string;
  trustIntro: string;
  trust: TrustItem[];
  footerAbout: string;
  footerColumns: FooterColumn[];
  /** `{year}` and `{brand}` are replaced when rendered. */
  copyright: string;
  disclaimer: string;
  ogImageUrl: string;
  seoDescription: string;
};

export const DEFAULT_CONTENT: SiteContent = {
  topbarRight: ['Tỷ lệ công khai theo từng thẻ', 'Giao thẻ thật toàn quốc'],
  heroEyebrow: 'VCA Mystery Card Club',
  heroTitle: 'Xé túi, lật thẻ,',
  heroTitleAccent: 'giữ trọn khoảnh khắc.',
  heroLede:
    'Thẻ Pokémon TCG chính hãng, tỷ lệ công khai đến từng lá. Trúng lá nào, lá đó vào thẳng bộ sưu tập của bạn và được giao tận tay khi bạn muốn.',
  heroImageUrl: '',
  trustEyebrow: 'Cam kết của VCA',
  trustTitle: 'Minh bạch trước, trong và sau mỗi lượt mở',
  trustIntro: 'Chúng tôi muốn bạn mở túi vì hứng thú, không phải vì đoán mò. Mọi con số đều hiện rõ trước khi bạn trả tiền.',
  trust: [
    {
      title: 'Tỷ lệ công bố là tỷ lệ thật',
      body: 'Con số trên trang được tính trực tiếp từ cấu hình quay thưởng và tự cập nhật khi một lá hết bản.',
    },
    {
      title: 'Lưu vết từng lượt',
      body: 'Thời gian, lá trúng, chi phí và tỷ lệ áp dụng đều được ghi lại để bạn tra cứu bất cứ lúc nào.',
    },
    {
      title: 'Thẻ của bạn, chỉ bạn quyết',
      body: 'Thẻ trúng nằm trong tài khoản của bạn. Không ai khác chuyển nhượng hay yêu cầu giao được.',
    },
    {
      title: 'Giao tận tay toàn quốc',
      body: 'Thẻ được bọc sleeve, toploader và đóng hộp chống sốc. Theo dõi mã vận đơn ngay trong tài khoản.',
    },
  ],
  footerAbout: 'Sưu tầm thẻ Pokémon TCG theo cách mới: mở túi mù với tỷ lệ công khai, lưu bộ sưu tập và nhận thẻ thật tận tay.',
  footerColumns: [
    {
      title: 'Túi mù',
      links: [
        { label: 'Mở túi mù', href: '/' },
        { label: 'Bộ sưu tập của tôi', href: '/account/collection' },
        { label: 'Lịch sử quay', href: '/account/mystery-history' },
        { label: 'Đơn giao thẻ', href: '/account/deliveries' },
        { label: 'Ví VCA', href: '/account/wallet' },
      ],
    },
    {
      title: 'Thẩm định',
      links: [
        { label: 'Dịch vụ & biểu phí', href: '/grading' },
        { label: 'Gửi thẻ thẩm định', href: '/grading/submit' },
        { label: 'Thẻ đã kiểm định', href: '/graded-cards' },
        { label: 'Tra cứu chứng nhận', href: '/verify' },
      ],
    },
    {
      title: 'Cửa hàng',
      links: [
        { label: 'Tất cả sản phẩm', href: '/products' },
        { label: 'Bài viết & hướng dẫn', href: '/blog' },
        { label: 'Đơn hàng của tôi', href: '/account/orders' },
      ],
    },
  ],
  copyright: '© {year} {brand}. Mọi quyền được bảo lưu.',
  disclaimer: 'Pokémon và các tên liên quan là thương hiệu của chủ sở hữu tương ứng.',
  ogImageUrl: '',
  seoDescription: 'Mở túi mù thẻ Pokémon TCG với tỷ lệ công khai từng lá, lưu bộ sưu tập và nhận thẻ thật tận tay.',
};

// ─── Limits ───────────────────────────────────────────────────────────────────
export const CONTENT_LIMITS = {
  short: 80,
  title: 120,
  long: 400,
  url: 500,
  linkLabel: 40,
  href: 300,
  trustMax: 4,
  columns: 3,
  linksPerColumn: 6,
} as const;

/** Links: same-site path ("/x", not "//x") or https only. */
export function isSafeLink(href: string): boolean {
  const v = String(href ?? '').trim();
  return (v.startsWith('/') && !v.startsWith('//')) || /^https:\/\/[^\s]+$/i.test(v);
}

/** Images: empty, same-site path, or http(s) (dev uploads are served from http://localhost). */
export function isSafeImageUrl(src: string): boolean {
  const v = String(src ?? '').trim();
  return v === '' || (v.startsWith('/') && !v.startsWith('//')) || /^https?:\/\/[^\s]+$/i.test(v);
}

// ─── Settings keys ────────────────────────────────────────────────────────────
const TEXT_KEYS = {
  heroEyebrow: 'content.hero_eyebrow',
  heroTitle: 'content.hero_title',
  heroTitleAccent: 'content.hero_title_accent',
  heroLede: 'content.hero_lede',
  heroImageUrl: 'content.hero_image_url',
  trustEyebrow: 'content.trust_eyebrow',
  trustTitle: 'content.trust_title',
  trustIntro: 'content.trust_intro',
  footerAbout: 'content.footer_about',
  copyright: 'content.copyright',
  disclaimer: 'content.disclaimer',
  ogImageUrl: 'content.og_image_url',
  seoDescription: 'content.seo_description',
} as const satisfies Partial<Record<keyof SiteContent, string>>;

const JSON_KEYS = {
  topbarRight: 'content.topbar_right',
  trust: 'content.trust',
  footerColumns: 'content.footer_columns',
} as const;

/** Image fields fall back to "" (no image) rather than to a default picture. */
const IMAGE_FIELDS = new Set<keyof SiteContent>(['heroImageUrl', 'ogImageUrl']);

function str(v: unknown): string {
  return typeof v === 'string' ? v.trim() : '';
}

function parseJson(v: string | undefined): unknown {
  if (!v) return undefined;
  try {
    return JSON.parse(v);
  } catch {
    return undefined;
  }
}

function parseTopbar(v: unknown): [string, string] {
  if (!Array.isArray(v)) return DEFAULT_CONTENT.topbarRight;
  const a = str(v[0]) || DEFAULT_CONTENT.topbarRight[0];
  const b = str(v[1]) || DEFAULT_CONTENT.topbarRight[1];
  return [a, b];
}

function parseTrust(v: unknown): TrustItem[] {
  if (!Array.isArray(v)) return DEFAULT_CONTENT.trust;
  const items = v
    .filter((x): x is Record<string, unknown> => !!x && typeof x === 'object')
    .map((x) => ({ title: str(x.title), body: str(x.body) }))
    .filter((x) => x.title)
    .slice(0, CONTENT_LIMITS.trustMax);
  return items.length ? items : DEFAULT_CONTENT.trust;
}

function parseColumns(v: unknown): FooterColumn[] {
  if (!Array.isArray(v)) return DEFAULT_CONTENT.footerColumns;
  const cols = v
    .filter((x): x is Record<string, unknown> => !!x && typeof x === 'object')
    .slice(0, CONTENT_LIMITS.columns)
    .map((x) => ({
      title: str(x.title),
      links: (Array.isArray(x.links) ? x.links : [])
        .filter((l): l is Record<string, unknown> => !!l && typeof l === 'object')
        .map((l) => ({ label: str(l.label), href: str(l.href) }))
        .filter((l) => l.label && isSafeLink(l.href))
        .slice(0, CONTENT_LIMITS.linksPerColumn),
    }))
    .filter((c) => c.title);
  return cols.length ? cols : DEFAULT_CONTENT.footerColumns;
}

/** Flat settings map → SiteContent. Never throws; blank/broken/unsafe → default. */
export function parseContent(raw: Record<string, string | undefined>): SiteContent {
  const out = { ...DEFAULT_CONTENT } as SiteContent;
  for (const [field, key] of Object.entries(TEXT_KEYS) as [keyof typeof TEXT_KEYS, string][]) {
    const v = str(raw[key]);
    if (IMAGE_FIELDS.has(field)) (out as any)[field] = v && isSafeImageUrl(v) ? v : DEFAULT_CONTENT[field];
    else (out as any)[field] = v || DEFAULT_CONTENT[field];
  }
  out.topbarRight = parseTopbar(parseJson(raw[JSON_KEYS.topbarRight]));
  out.trust = parseTrust(parseJson(raw[JSON_KEYS.trust]));
  out.footerColumns = parseColumns(parseJson(raw[JSON_KEYS.footerColumns]));
  return out;
}

/** SiteContent → flat settings map (arrays as JSON strings). */
export function contentToSettings(c: SiteContent): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [field, key] of Object.entries(TEXT_KEYS) as [keyof typeof TEXT_KEYS, string][]) {
    out[key] = str(c[field]);
  }
  out[JSON_KEYS.topbarRight] = JSON.stringify(c.topbarRight.map(str));
  out[JSON_KEYS.trust] = JSON.stringify(c.trust.map((t) => ({ title: str(t.title), body: str(t.body) })));
  out[JSON_KEYS.footerColumns] = JSON.stringify(
    c.footerColumns.map((col) => ({
      title: str(col.title),
      links: col.links.map((l) => ({ label: str(l.label), href: str(l.href) })),
    })),
  );
  return out;
}

const TEXT_LIMIT: Record<keyof typeof TEXT_KEYS, number> = {
  heroEyebrow: CONTENT_LIMITS.short,
  heroTitle: CONTENT_LIMITS.title,
  heroTitleAccent: CONTENT_LIMITS.title,
  heroLede: CONTENT_LIMITS.long,
  heroImageUrl: CONTENT_LIMITS.url,
  trustEyebrow: CONTENT_LIMITS.short,
  trustTitle: CONTENT_LIMITS.title,
  trustIntro: CONTENT_LIMITS.long,
  footerAbout: CONTENT_LIMITS.long,
  copyright: CONTENT_LIMITS.title,
  disclaimer: CONTENT_LIMITS.title * 2,
  ogImageUrl: CONTENT_LIMITS.url,
  seoDescription: 300,
};

/**
 * Text fields the admin must fill (red asterisk). Every topbar line, commitment (title + body),
 * footer column title and link (label + href) is required too. Other text fields may stay blank
 * and then show the default copy.
 */
export const CONTENT_REQUIRED: ReadonlySet<keyof SiteContent> = new Set<keyof SiteContent>([
  'heroTitle',
  'heroLede',
  'trustTitle',
  'footerAbout',
  'copyright',
  'seoDescription',
]);

const REQUIRED_MSG = 'Không được để trống';

/** Server + client validation. Error keys are dotted paths ("footerColumns.0.links.1.href"). */
export function validateContent(c: SiteContent): { errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  const tooLong = (path: string, v: string, max: number) => {
    if (str(v).length > max) errors[path] = `Tối đa ${max} ký tự`;
  };
  const required = (path: string, v: unknown) => {
    if (!errors[path] && !str(v)) errors[path] = REQUIRED_MSG;
  };
  for (const field of Object.keys(TEXT_KEYS) as (keyof typeof TEXT_KEYS)[]) {
    tooLong(field, c[field] as string, TEXT_LIMIT[field]);
    if (CONTENT_REQUIRED.has(field)) required(field, c[field]);
  }
  for (const f of ['heroImageUrl', 'ogImageUrl'] as const) {
    if (!errors[f] && !isSafeImageUrl(c[f])) errors[f] = 'Ảnh phải là đường dẫn bắt đầu bằng / hoặc http(s)://';
  }
  if (!Array.isArray(c.topbarRight) || c.topbarRight.length !== 2) errors.topbarRight = 'Cần đúng 2 dòng';
  else
    c.topbarRight.forEach((t, i) => {
      tooLong(`topbarRight.${i}`, t, CONTENT_LIMITS.short);
      required(`topbarRight.${i}`, t);
    });

  if (!Array.isArray(c.trust) || c.trust.length > CONTENT_LIMITS.trustMax)
    errors.trust = `Tối đa ${CONTENT_LIMITS.trustMax} cam kết`;
  else
    c.trust.forEach((t, i) => {
      tooLong(`trust.${i}.title`, t.title, CONTENT_LIMITS.short);
      tooLong(`trust.${i}.body`, t.body, CONTENT_LIMITS.long);
      required(`trust.${i}.title`, t.title);
      required(`trust.${i}.body`, t.body);
    });

  if (!Array.isArray(c.footerColumns) || c.footerColumns.length > CONTENT_LIMITS.columns) {
    errors.footerColumns = `Tối đa ${CONTENT_LIMITS.columns} cột`;
  } else {
    c.footerColumns.forEach((col, i) => {
      tooLong(`footerColumns.${i}.title`, col.title, CONTENT_LIMITS.linkLabel);
      required(`footerColumns.${i}.title`, col.title);
      if (col.links.length > CONTENT_LIMITS.linksPerColumn)
        errors[`footerColumns.${i}.links`] = `Tối đa ${CONTENT_LIMITS.linksPerColumn} link mỗi cột`;
      col.links.forEach((l, j) => {
        const base = `footerColumns.${i}.links.${j}`;
        tooLong(`${base}.label`, l.label, CONTENT_LIMITS.linkLabel);
        required(`${base}.label`, l.label);
        if (str(l.href).length > CONTENT_LIMITS.href) errors[`${base}.href`] = `Tối đa ${CONTENT_LIMITS.href} ký tự`;
        else if (!str(l.href)) errors[`${base}.href`] = 'Nhập đường dẫn, ví dụ /products';
        else if (!isSafeLink(l.href)) errors[`${base}.href`] = 'Link phải bắt đầu bằng / (trang trong web) hoặc https://';
      });
    });
  }
  return { errors };
}

/** "{year}" / "{brand}" placeholders for the copyright line. */
export function renderCopyright(template: string, brand: string, year = new Date().getFullYear()): string {
  return template.replace(/\{year\}/g, String(year)).replace(/\{brand\}/g, brand);
}
