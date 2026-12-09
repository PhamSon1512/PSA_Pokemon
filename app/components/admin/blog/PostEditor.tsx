import type { PostDraft } from './post-form';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useFetcher, useNavigate } from 'react-router';
import { AlertCircle, ArrowLeft, ExternalLink, Loader2, RefreshCw, Save, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { CountedTextarea, FieldError, FieldLabel, ImageDropzone, Panel } from '~/components/admin/kit';
import { RichTextEditor } from '~/components/admin/RichTextEditor';
import { Button } from '~/components/ui/button';
import { ConfirmDialog } from '~/components/ui/confirm-dialog';
import { StatusBadge } from '~/components/ui/status-badge';
import { cn } from '~/lib/utils';
import {
  LIMITS,
  POST_CATEGORIES,
  POST_STATUSES,
  postSlug,
  postStatusHint,
  postStatusLabel,
  postStatusTone,
  validatePostDraft,
} from './post-form';
import { useUnsavedGuard } from './unsaved-guard';

export type PostActionResult = { ok: boolean; id?: string; errors?: Record<string, string>; message?: string; deleted?: boolean };

const inputCls =
  'h-10 w-full rounded-xl border border-line bg-white px-3 text-[13.5px] text-text-main outline-none transition placeholder:text-[#9aa1b3] focus:border-vca-500/50 focus:ring-4 focus:ring-vca-500/10 aria-[invalid=true]:border-red-400 dark:bg-white/[0.03]';

const FIELD_ORDER: (keyof PostDraft | 'form')[] = [
  'title',
  'content',
  'status',
  'slug',
  'coverImage',
  'excerpt',
  'seoTitle',
  'seoDescription',
  'form',
];
const FIELD_NAMES: Record<string, string> = {
  title: 'Tiêu đề',
  content: 'Nội dung',
  status: 'Trạng thái',
  slug: 'Đường dẫn',
  excerpt: 'Tóm tắt',
  seoTitle: 'Tiêu đề SEO',
  seoDescription: 'Mô tả SEO',
  form: 'Bài viết',
};

export function PostEditor({ mode, initial, postId }: { mode: 'create' | 'edit'; initial: PostDraft; postId?: string }) {
  const navigate = useNavigate();
  const fetcher = useFetcher<PostActionResult>();
  const deleteFetcher = useFetcher<PostActionResult>();
  const [d, setD] = useState<PostDraft>(initial);
  const [baseline, setBaseline] = useState(() => JSON.stringify(initial));
  const [slugAuto, setSlugAuto] = useState(mode === 'create' && !initial.slug);
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [submitted, setSubmitted] = useState(false);
  const [serverErrors, setServerErrors] = useState<Record<string, string>>({});
  const [deleteOpen, setDeleteOpen] = useState(false);
  const summaryRef = useRef<HTMLDivElement>(null);

  const dirty = JSON.stringify(d) !== baseline;
  const guard = useUnsavedGuard(dirty);
  const saving = fetcher.state !== 'idle';
  const deleting = deleteFetcher.state !== 'idle';

  const localErrors = useMemo(() => validatePostDraft(d), [d]);
  const errorFor = (k: string) => serverErrors[k] || ((submitted || touched[k]) && localErrors[k]) || undefined;
  const set = <K extends keyof PostDraft>(k: K, v: PostDraft[K]) => {
    setD((prev) => {
      const next = { ...prev, [k]: v };
      if (k === 'title' && slugAuto) next.slug = postSlug(String(v));
      return next;
    });
    if (serverErrors[k]) setServerErrors(({ [k]: _drop, ...rest }) => rest);
  };
  const blur = (k: string) => setTouched((t) => ({ ...t, [k]: true }));

  // Save result.
  useEffect(() => {
    if (fetcher.state !== 'idle' || !fetcher.data) return;
    const res = fetcher.data;
    if (res.ok) {
      toast.success(res.message || 'Đã lưu bài viết');
      setBaseline(JSON.stringify(d));
      setServerErrors({});
      if (mode === 'create') {
        guard.allowNextNavigation();
        navigate('/admin/blog');
      }
    } else {
      setServerErrors(res.errors ?? {});
      toast.error(res.message || 'Chưa lưu được, vui lòng sửa các ô báo lỗi');
      requestAnimationFrame(() => summaryRef.current?.focus());
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fetcher.state, fetcher.data]);

  useEffect(() => {
    if (deleteFetcher.state !== 'idle' || !deleteFetcher.data) return;
    if (deleteFetcher.data.ok) {
      toast.success('Đã xoá bài viết');
      guard.allowNextNavigation();
      navigate('/admin/blog');
    } else {
      toast.error(deleteFetcher.data.message || 'Không xoá được bài viết');
      setDeleteOpen(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deleteFetcher.state, deleteFetcher.data]);

  const save = () => {
    setSubmitted(true);
    if (Object.keys(localErrors).length) {
      toast.error('Vui lòng sửa các ô báo lỗi trước khi lưu');
      requestAnimationFrame(() => summaryRef.current?.focus());
      return;
    }
    fetcher.submit({ intent: 'save', payload: JSON.stringify(d) }, { method: 'post' });
  };

  const allErrors = { ...(submitted ? localErrors : {}), ...serverErrors };
  const errorKeys = FIELD_ORDER.filter((k) => allErrors[k]);

  const seoTitle = d.seoTitle || d.title || 'Tiêu đề bài viết';
  const seoDesc = d.seoDescription || d.excerpt || 'Mô tả ngắn sẽ hiện ở kết quả tìm kiếm Google. Nên viết 120–160 ký tự.';

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
      className="space-y-5"
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <Button type="button" variant="outline" size="icon" asChild className="shrink-0 rounded-xl">
            <Link to="/admin/blog" aria-label="Về danh sách bài viết">
              <ArrowLeft className="h-4 w-4" />
            </Link>
          </Button>
          <div className="min-w-0">
            <h1 className="text-text-main truncate text-[20px] font-bold">{mode === 'create' ? 'Viết bài mới' : 'Sửa bài viết'}</h1>
            <p className="text-[12.5px] text-[#7a8196]" aria-live="polite">
              {saving
                ? 'Đang lưu…'
                : dirty
                  ? 'Có thay đổi chưa lưu'
                  : mode === 'edit'
                    ? 'Mọi thay đổi đã được lưu'
                    : 'Điền tiêu đề và nội dung rồi bấm Lưu'}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {mode === 'edit' && postId && (
            <>
              {initial.status === 'PUBLISHED' && (
                <Button type="button" variant="outline" asChild className="rounded-xl">
                  <a href={`/blog/${initial.slug}`} target="_blank" rel="noreferrer">
                    <ExternalLink className="mr-1.5 h-4 w-4" /> Xem bài
                  </a>
                </Button>
              )}
              <Button
                type="button"
                variant="outline"
                onClick={() => setDeleteOpen(true)}
                className="rounded-xl text-red-600 hover:bg-red-50 hover:text-red-700"
              >
                <Trash2 className="mr-1.5 h-4 w-4" /> Xoá
              </Button>
            </>
          )}
          <Button type="button" variant="outline" asChild className="rounded-xl">
            <Link to="/admin/blog">Huỷ</Link>
          </Button>
          <Button
            type="submit"
            disabled={saving}
            className="bg-vca-900 hover:bg-vca-800 dark:bg-gold-400 dark:text-vca-950 rounded-xl font-semibold text-white"
          >
            {saving ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Save className="mr-1.5 h-4 w-4" />}
            {mode === 'create' ? 'Lưu bài viết' : 'Lưu thay đổi'}
          </Button>
        </div>
      </div>

      {errorKeys.length > 0 && (
        <div
          ref={summaryRef}
          tabIndex={-1}
          role="alert"
          className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-[13px] text-red-700 outline-none dark:border-red-500/20 dark:bg-red-500/10 dark:text-red-300"
        >
          <p className="flex items-center gap-1.5 font-semibold">
            <AlertCircle className="h-4 w-4" /> Còn {errorKeys.length} chỗ cần sửa trước khi lưu:
          </p>
          <ul className="mt-1.5 list-disc space-y-0.5 pl-6">
            {errorKeys.map((k) => (
              <li key={k}>
                <a href={`#post-${k}`} className="underline-offset-2 hover:underline">
                  {FIELD_NAMES[k] ?? k}: {allErrors[k]}
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        {/* Left: writing */}
        <div className="space-y-5">
          <Panel>
            <div className="space-y-5">
              <div>
                <FieldLabel htmlFor="post-title" required count={d.title.length} max={LIMITS.title}>
                  Tiêu đề
                </FieldLabel>
                <input
                  id="post-title"
                  value={d.title}
                  onChange={(e) => set('title', e.target.value)}
                  onBlur={() => blur('title')}
                  placeholder="Ví dụ: Hướng dẫn gửi thẻ đi chấm điểm"
                  aria-invalid={!!errorFor('title')}
                  className={cn(inputCls, 'h-12 text-[16px] font-semibold')}
                />
                <FieldError>{errorFor('title')}</FieldError>
              </div>
              <div id="post-content">
                <FieldLabel required={d.status === 'PUBLISHED'} hint={d.status === 'PUBLISHED' ? undefined : '(có thể viết sau)'}>
                  Nội dung
                </FieldLabel>
                <RichTextEditor value={d.content} onChange={(v) => set('content', v)} error={errorFor('content')} />
              </div>
            </div>
          </Panel>
        </div>

        {/* Right: settings */}
        <aside className="space-y-5">
          <Panel title="Trạng thái">
            <div id="post-status" role="radiogroup" aria-label="Trạng thái bài viết" className="space-y-2">
              {POST_STATUSES.map((s) => (
                <label
                  key={s}
                  className={cn(
                    'flex cursor-pointer items-start gap-2.5 rounded-xl border px-3 py-2.5 transition',
                    d.status === s ? 'border-vca-500/50 bg-vca-50/60 dark:bg-vca-500/10' : 'border-line hover:border-vca-500/30',
                  )}
                >
                  <input
                    type="radio"
                    name="post-status"
                    value={s}
                    checked={d.status === s}
                    onChange={() => set('status', s)}
                    className="accent-vca-700 mt-1"
                  />
                  <span>
                    <StatusBadge status={s} label={postStatusLabel(s)} tone={postStatusTone(s)} />
                    <span className="mt-1 block text-[12px] text-[#7a8196]">{postStatusHint(s)}</span>
                  </span>
                </label>
              ))}
            </div>
            <FieldError>{errorFor('status')}</FieldError>
            <div className="mt-4">
              <FieldLabel htmlFor="post-category">Danh mục</FieldLabel>
              <select
                id="post-category"
                value={d.category}
                onChange={(e) => set('category', e.target.value)}
                className={cn(inputCls, 'cursor-pointer')}
              >
                {POST_CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>
          </Panel>

          <Panel title="Đường dẫn">
            <FieldLabel htmlFor="post-slug" required hint={slugAuto ? '(tự tạo từ tiêu đề)' : undefined}>
              Đường dẫn bài viết
            </FieldLabel>
            <div className="border-line focus-within:border-vca-500/50 flex items-center rounded-xl border bg-[#fafbfd] pl-3 text-[13px] text-[#7a8196] dark:bg-white/[0.02]">
              <span className="shrink-0">/blog/</span>
              <input
                id="post-slug"
                value={d.slug}
                onChange={(e) => {
                  setSlugAuto(false);
                  set('slug', e.target.value.toLowerCase().replace(/\s+/g, '-'));
                }}
                onBlur={() => {
                  blur('slug');
                  if (d.slug) set('slug', postSlug(d.slug));
                }}
                aria-invalid={!!errorFor('slug')}
                placeholder="huong-dan-gui-the"
                className="text-text-main h-10 min-w-0 flex-1 bg-transparent pr-3 outline-none"
              />
            </div>
            <FieldError>{errorFor('slug')}</FieldError>
            {!slugAuto && (
              <button
                type="button"
                onClick={() => {
                  setSlugAuto(true);
                  set('slug', postSlug(d.title));
                }}
                className="text-vca-700 dark:text-gold-300 mt-2 inline-flex cursor-pointer items-center gap-1 text-[12.5px] font-medium hover:underline"
              >
                <RefreshCw className="h-3.5 w-3.5" /> Tạo lại từ tiêu đề
              </button>
            )}
          </Panel>

          <Panel title="Ảnh bìa">
            <div id="post-coverImage">
              <ImageDropzone value={d.coverImage} onChange={(url) => set('coverImage', url)} aspect="aspect-[16/9]" />
            </div>
          </Panel>

          <Panel title="Tóm tắt" description="Hiện ở danh sách tin tức và khi chia sẻ bài.">
            <label htmlFor="post-excerpt" className="sr-only">
              Tóm tắt
            </label>
            <CountedTextarea
              id="post-excerpt"
              value={d.excerpt}
              onChange={(v) => set('excerpt', v)}
              max={LIMITS.excerpt}
              rows={4}
              placeholder="2–3 câu nói bài viết này về điều gì"
              invalid={!!errorFor('excerpt')}
            />
            <FieldError>{errorFor('excerpt')}</FieldError>
          </Panel>

          <Panel title="Hiển thị trên Google" description="Để trống sẽ dùng tiêu đề và tóm tắt.">
            <div className="space-y-4">
              <div>
                <FieldLabel htmlFor="post-seoTitle" count={d.seoTitle.length} max={LIMITS.seoTitle}>
                  Tiêu đề SEO
                </FieldLabel>
                <input
                  id="post-seoTitle"
                  value={d.seoTitle}
                  maxLength={LIMITS.seoTitle}
                  onChange={(e) => set('seoTitle', e.target.value)}
                  placeholder={d.title || 'Tiêu đề hiện trên Google'}
                  aria-invalid={!!errorFor('seoTitle')}
                  className={inputCls}
                />
                <FieldError>{errorFor('seoTitle')}</FieldError>
              </div>
              <div>
                <FieldLabel htmlFor="post-seoDescription">Mô tả SEO</FieldLabel>
                <CountedTextarea
                  id="post-seoDescription"
                  value={d.seoDescription}
                  onChange={(v) => set('seoDescription', v)}
                  max={LIMITS.seoDescription}
                  rows={3}
                  placeholder="Mô tả ngắn hiện dưới tiêu đề trên Google"
                />
              </div>
              <div className="border-line rounded-xl border bg-white p-3 dark:bg-white/[0.03]" aria-label="Xem trước trên Google">
                <p className="mb-1 text-[11px] font-semibold tracking-wide text-[#9aa1b3] uppercase">Xem trước</p>
                <p className="truncate text-[12px] text-[#4d5156] dark:text-gray-400">vcatcg.vn › blog › {d.slug || 'duong-dan'}</p>
                <p className="line-clamp-1 text-[16px] leading-snug text-[#1a0dab] dark:text-[#8ab4f8]">{seoTitle}</p>
                <p className="line-clamp-2 text-[12.5px] text-[#4d5156] dark:text-gray-400">{seoDesc}</p>
              </div>
            </div>
          </Panel>
        </aside>
      </div>

      {guard.dialog}

      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={(o) => !deleting && setDeleteOpen(o)}
        title={`Xoá bài viết “${initial.title}”?`}
        description="Bài viết sẽ bị xoá hẳn khỏi hệ thống và gỡ khỏi trang Tin tức. Không thể khôi phục."
        confirmLabel="Xoá bài viết"
        cancelLabel="Giữ lại"
        loading={deleting}
        onConfirm={() => {
          deleteFetcher.submit({ intent: 'delete' }, { method: 'post' });
        }}
      />
    </form>
  );
}
