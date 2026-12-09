/** Blog post (bài viết) — vocabulary and pure rules shared by the admin screens and the server. */
import type { StatusTone } from '~/components/ui/status-badge';
import { normalizeText } from '~/components/ui/list-controls';

export const POST_STATUSES = ['DRAFT', 'PUBLISHED', 'ARCHIVED'] as const;
export type PostStatus = (typeof POST_STATUSES)[number];

const STATUS_META: Record<PostStatus, { label: string; tone: StatusTone; hint: string }> = {
  DRAFT: { label: 'Bản nháp', tone: 'neutral', hint: 'Chỉ quản trị viên thấy' },
  PUBLISHED: { label: 'Đã xuất bản', tone: 'success', hint: 'Hiển thị công khai trên trang Tin tức' },
  ARCHIVED: { label: 'Đã ẩn', tone: 'warning', hint: 'Gỡ khỏi trang Tin tức, vẫn giữ nội dung' },
};
export function postStatusLabel(s: string) {
  return STATUS_META[s as PostStatus]?.label ?? s;
}
export function postStatusTone(s: string): StatusTone {
  return STATUS_META[s as PostStatus]?.tone ?? 'neutral';
}
export function postStatusHint(s: string) {
  return STATUS_META[s as PostStatus]?.hint ?? '';
}

export const POST_CATEGORIES = [
  { value: 'NEWS', label: 'Tin tức' },
  { value: 'GUIDE', label: 'Hướng dẫn' },
  { value: 'REVIEW', label: 'Đánh giá' },
  { value: 'MARKET_ANALYSIS', label: 'Phân tích thị trường' },
] as const;
export function postCategoryLabel(v: string | null | undefined) {
  return POST_CATEGORIES.find((c) => c.value === v)?.label ?? '—';
}

export const LIMITS = { title: 150, slug: 120, excerpt: 300, seoTitle: 60, seoDescription: 160 } as const;

export type PostDraft = {
  title: string;
  slug: string;
  excerpt: string;
  content: string;
  coverImage: string | null;
  category: string;
  status: PostStatus;
  seoTitle: string;
  seoDescription: string;
};

export const EMPTY_POST: PostDraft = {
  title: '',
  slug: '',
  excerpt: '',
  content: '',
  coverImage: null,
  category: 'NEWS',
  status: 'DRAFT',
  seoTitle: '',
  seoDescription: '',
};

/** URL slug from a Vietnamese title (longer than kit.slugifyVi's 48 chars). */
export function postSlug(input: string) {
  return normalizeText(input)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, LIMITS.slug)
    .replace(/-+$/g, '');
}

export function plainTextLength(html: string) {
  return html
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/g, ' ')
    .trim().length;
}

export function validatePostDraft(d: PostDraft): Record<string, string> {
  const e: Record<string, string> = {};
  if (!d.title.trim()) e.title = 'Nhập tiêu đề bài viết';
  else if (d.title.length > LIMITS.title) e.title = `Tiêu đề tối đa ${LIMITS.title} ký tự`;
  if (!d.slug.trim()) e.slug = 'Nhập đường dẫn, ví dụ: huong-dan-cham-diem-the';
  else if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(d.slug)) e.slug = 'Chỉ dùng chữ thường không dấu, số và dấu gạch ngang';
  else if (d.slug.length > LIMITS.slug) e.slug = `Đường dẫn tối đa ${LIMITS.slug} ký tự`;
  if (!POST_STATUSES.includes(d.status)) e.status = 'Chọn trạng thái';
  if (d.status === 'PUBLISHED' && plainTextLength(d.content) === 0) e.content = 'Bài viết xuất bản cần có nội dung';
  if (d.excerpt.length > LIMITS.excerpt) e.excerpt = `Tóm tắt tối đa ${LIMITS.excerpt} ký tự`;
  if (d.seoTitle.length > LIMITS.seoTitle) e.seoTitle = `Tiêu đề SEO tối đa ${LIMITS.seoTitle} ký tự`;
  if (d.seoDescription.length > LIMITS.seoDescription) e.seoDescription = `Mô tả SEO tối đa ${LIMITS.seoDescription} ký tự`;
  return e;
}

/** Coerce untrusted JSON from a form post into a PostDraft (unknown keys dropped). */
export function parsePostDraft(raw: unknown): PostDraft {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const str = (v: unknown) => (typeof v === 'string' ? v : '');
  const status = POST_STATUSES.includes(o.status as PostStatus) ? (o.status as PostStatus) : 'DRAFT';
  return {
    title: str(o.title),
    slug: str(o.slug).trim(),
    excerpt: str(o.excerpt),
    content: str(o.content),
    coverImage: str(o.coverImage) || null,
    category: str(o.category) || 'NEWS',
    status,
    seoTitle: str(o.seoTitle),
    seoDescription: str(o.seoDescription),
  };
}
