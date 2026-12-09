import type { ReactNode } from 'react';
import type { Route } from './+types/_index';
import type { SummaryItem } from '~/components/admin/settings-kit';
import type { SiteContent } from '~/lib/site-content';
import { useEffect, useMemo, useRef, useState } from 'react';
import { data, useFetcher } from 'react-router';
import {
  ExternalLink,
  Eye,
  Globe,
  LayoutTemplate,
  PanelBottom,
  PanelTop,
  Plus,
  RotateCcw,
  ScrollText,
  ShieldCheck,
  Trash2,
  Truck,
} from 'lucide-react';
import { toast } from 'sonner';
import { getDb } from '~/.server/db';
import { requireAdminSession } from '~/.server/guard';
import { recordAuditLog } from '~/.server/services/audit-log.service';
import { getAllSettings, getSiteSettings, updateSettingsMap } from '~/.server/services/settings.service';
import { FieldError, FieldLabel, ImageDropzone, Panel } from '~/components/admin/kit';
import {
  ErrorSummary,
  focusField,
  MarkedTabs,
  PreviewFrame,
  SaveBar,
  TabPanel,
  useLeaveGuard,
  useShownErrors,
  useTabErrorCounts,
  useUrlTab,
} from '~/components/admin/settings-kit';
import { Button } from '~/components/ui/button';
import { Input } from '~/components/ui/input';
import { Textarea } from '~/components/ui/textarea';
import {
  CONTENT_LIMITS,
  CONTENT_REQUIRED,
  contentToSettings,
  DEFAULT_CONTENT,
  renderCopyright,
  validateContent,
} from '~/lib/site-content';

export async function loader({ request, context }: Route.LoaderArgs) {
  const { headers } = await requireAdminSession(request, context);
  const site = await getSiteSettings(getDb(context));
  return data(
    {
      content: site.content,
      brand: site.site.name,
      tagline: site.site.tagline,
      domain: site.site.domain,
      logoUrl: site.site.logoUrl,
    },
    headers ? { headers } : undefined,
  );
}

export async function action({ request, context }: Route.ActionArgs) {
  const { user } = await requireAdminSession(request, context);
  let content: SiteContent;
  try {
    content = JSON.parse(String((await request.formData()).get('payload') ?? ''));
  } catch {
    return data(
      { ok: false as const, errors: {} as Record<string, string>, message: 'Dữ liệu gửi lên không hợp lệ' },
      { status: 400 },
    );
  }
  const { errors } = validateContent(content);
  if (Object.keys(errors).length) {
    return data({ ok: false as const, errors, message: 'Vui lòng sửa các ô báo lỗi' }, { status: 400 });
  }
  const db = getDb(context);
  // Only content.* keys can come out of contentToSettings — nothing else is writable from here.
  const updates = contentToSettings(content);
  const before = await getAllSettings(db);
  const changed = Object.entries(updates).filter(([k, v]) => (before[k] ?? '') !== v);
  if (changed.length) {
    // updateSettingsMap also clears the 60s settings cache, so the public site shows the change right away.
    await updateSettingsMap(db, Object.fromEntries(changed));
    await recordAuditLog(db as any, {
      actorId: user.id,
      actorEmail: user.email,
      action: 'CONTENT_UPDATED',
      resource: 'settings',
      summary: `Cập nhật nội dung website: ${changed.map(([k]) => k.replace('content.', '')).join(', ')}`,
      ip: request.headers.get('cf-connecting-ip'),
    });
  }
  return data({
    ok: true as const,
    errors: {} as Record<string, string>,
    message: changed.length ? 'Đã lưu nội dung website' : 'Không có thay đổi nào',
  });
}

export const meta: Route.MetaFunction = () => [{ title: 'Nội dung website — Quản trị VCA TCG' }];

const TABS = ['topbar', 'hero', 'trust', 'footer', 'seo'] as const;
type Tab = (typeof TABS)[number];
const TAB_LABEL: Record<Tab, string> = {
  topbar: 'Dải trên cùng',
  hero: 'Hero trang chủ',
  trust: 'Cam kết',
  footer: 'Footer',
  seo: 'SEO & chia sẻ',
};

type TextField = Exclude<keyof SiteContent, 'topbarRight' | 'trust' | 'footerColumns'>;

const LABEL: Record<TextField, string> = {
  heroEyebrow: 'Dòng nhỏ phía trên',
  heroTitle: 'Tiêu đề',
  heroTitleAccent: 'Phần tiêu đề nổi bật',
  heroLede: 'Đoạn mô tả',
  heroImageUrl: 'Ảnh nền hero',
  trustEyebrow: 'Dòng nhỏ phía trên',
  trustTitle: 'Tiêu đề khối cam kết',
  trustIntro: 'Đoạn giới thiệu',
  footerAbout: 'Đoạn giới thiệu dưới logo',
  copyright: 'Dòng bản quyền',
  disclaimer: 'Dòng miễn trừ',
  ogImageUrl: 'Ảnh chia sẻ',
  seoDescription: 'Mô tả trang (hiện trên Google)',
};

function tabOf(key: string): Tab {
  if (key.startsWith('topbarRight')) return 'topbar';
  if (key.startsWith('hero')) return 'hero';
  if (key.startsWith('trust')) return 'trust';
  if (key.startsWith('footer') || key === 'copyright' || key === 'disclaimer') return 'footer';
  return 'seo';
}

function labelOf(key: string): string {
  if (key in LABEL) return LABEL[key as TextField];
  let m = key.match(/^topbarRight\.(\d)/);
  if (m) return `Dòng ${+m[1] + 1}`;
  m = key.match(/^trust\.(\d+)\.(title|body)/);
  if (m) return `Cam kết ${+m[1] + 1} — ${m[2] === 'title' ? 'tiêu đề' : 'mô tả'}`;
  m = key.match(/^footerColumns\.(\d+)\.links\.(\d+)\.(label|href)/);
  if (m) return `Cột ${+m[1] + 1}, link ${+m[2] + 1} — ${m[3] === 'label' ? 'tên' : 'đường dẫn'}`;
  m = key.match(/^footerColumns\.(\d+)/);
  if (m) return `Tiêu đề cột ${+m[1] + 1}`;
  return key;
}

const fid = (key: string) => `ct-${key.replace(/\./g, '-')}`;
const TRUST_ICONS = [Eye, ScrollText, ShieldCheck, Truck];
const HOME_TITLE = 'VCA TCG — Túi mù thẻ Pokémon TCG, tỷ lệ công khai từng lá';

export default function ContentPage({ loaderData }: Route.ComponentProps) {
  const {
    content: initial,
    brand,
    tagline,
    domain,
    logoUrl,
  } = loaderData as {
    content: SiteContent;
    brand: string;
    tagline: string;
    domain: string;
    logoUrl: string;
  };
  const fetcher = useFetcher<typeof action>();
  const [c, setC] = useState<SiteContent>(initial);
  const [tab, setTab] = useUrlTab(TABS, 'hero');
  const [summary, setSummary] = useState(false);
  const saving = fetcher.state !== 'idle';

  // After a save the loader re-runs: show what is stored now.
  const initialKey = JSON.stringify(initial);
  useEffect(() => setC(JSON.parse(initialKey)), [initialKey]);
  const dirty = JSON.stringify(c) !== initialKey;
  const leaveGuard = useLeaveGuard(dirty && !saving);

  const all = useMemo(() => validateContent(c).errors as Record<string, string | undefined>, [c]);
  const { shown, blur, showAll, replace } = useShownErrors(all);
  const tabErrors = useTabErrorCounts<Tab>(shown, tabOf);

  const tabDirty = (t: Tab) => {
    const keys = (Object.keys(c) as (keyof SiteContent)[]).filter((k) => tabOf(k) === t);
    return keys.some((k) => JSON.stringify(c[k]) !== JSON.stringify(initial[k]));
  };

  const undoSnapshot = useRef<SiteContent | null>(null);
  const isUndo = useRef(false);
  useEffect(() => {
    if (fetcher.state !== 'idle' || !fetcher.data) return;
    const res = fetcher.data;
    if (!res.ok) {
      replace(res.errors ?? {});
      setSummary(true);
      toast.error(res.message, { description: 'Nội dung bạn nhập vẫn được giữ nguyên.' });
      return;
    }
    replace({});
    setSummary(false);
    if (isUndo.current) {
      isUndo.current = false;
      toast.success('Đã khôi phục nội dung trước đó');
      return;
    }
    const prev = undoSnapshot.current;
    if (prev && res.message !== 'Không có thay đổi nào') {
      toast.success(`${res.message}. Trang công khai đã cập nhật.`, {
        duration: 10_000,
        action: {
          label: 'Hoàn tác',
          onClick: () => {
            isUndo.current = true;
            fetcher.submit({ payload: JSON.stringify(prev) }, { method: 'post' });
          },
        },
      });
    } else toast.info(res.message);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fetcher.state, fetcher.data]);

  const jump = (key: string) => {
    setTab(tabOf(key));
    focusField(fid(key));
  };

  const save = () => {
    if (!showAll()) {
      setSummary(true);
      const first = Object.keys(all).find((k) => all[k]);
      if (first) jump(first);
      return;
    }
    setSummary(false);
    undoSnapshot.current = JSON.parse(initialKey);
    fetcher.submit({ payload: JSON.stringify(c) }, { method: 'post' });
  };

  const discard = () => {
    setC(JSON.parse(initialKey));
    replace({});
    setSummary(false);
    toast.info('Đã bỏ các thay đổi chưa lưu');
  };

  const patch = (next: Partial<SiteContent>) => setC((x) => ({ ...x, ...next }));

  const summaryItems: SummaryItem[] = summary
    ? Object.entries(shown).map(([key, message]) => ({
        key,
        label: `${labelOf(key)} (${TAB_LABEL[tabOf(key)]})`,
        message,
        onJump: () => jump(key),
      }))
    : [];

  const text = (field: TextField, opts: { max: number; rows?: number; hint?: string; placeholder?: string }) => {
    const value = c[field] as string;
    const required = CONTENT_REQUIRED.has(field);
    const isDefault = value === DEFAULT_CONTENT[field];
    const id = fid(field);
    const err = shown[field];
    const Comp = opts.rows ? Textarea : Input;
    return (
      <div>
        <div className="flex items-end justify-between gap-2">
          <FieldLabel
            htmlFor={id}
            required={required}
            hint={required ? undefined : '(không bắt buộc)'}
            count={value.length}
            max={opts.max}
          >
            {LABEL[field]}
          </FieldLabel>
          {!isDefault && (
            <button
              type="button"
              onClick={() => patch({ [field]: DEFAULT_CONTENT[field] } as Partial<SiteContent>)}
              className="text-vca-700 dark:text-gold-300 mb-1.5 inline-flex shrink-0 cursor-pointer items-center gap-1 text-[11.5px] font-semibold hover:underline"
            >
              <RotateCcw className="h-3 w-3" /> Dùng chữ mặc định
            </button>
          )}
        </div>
        <Comp
          id={id}
          value={value}
          rows={opts.rows}
          placeholder={opts.placeholder ?? (required ? undefined : `Để trống: "${String(DEFAULT_CONTENT[field]).slice(0, 60)}"`)}
          aria-invalid={!!err || undefined}
          aria-describedby={err ? `${id}-err` : opts.hint ? `${id}-hint` : undefined}
          onChange={(e: React.ChangeEvent<HTMLInputElement & HTMLTextAreaElement>) =>
            patch({ [field]: e.target.value } as Partial<SiteContent>)
          }
          onBlur={() => blur(field)}
          className="rounded-xl"
        />
        {err ? (
          <div id={`${id}-err`}>
            <FieldError>{err}</FieldError>
          </div>
        ) : (
          opts.hint && (
            <p id={`${id}-hint`} className="mt-1 text-[12px] text-[#7a8196]">
              {opts.hint}
            </p>
          )
        )}
      </div>
    );
  };

  const image = (field: 'heroImageUrl' | 'ogImageUrl', hint: string, aspect: string) => (
    <div>
      <FieldLabel htmlFor={fid(field)} hint="(không bắt buộc)">
        {LABEL[field]}
      </FieldLabel>
      <div className="max-w-[360px]">
        <ImageDropzone
          id={fid(field)}
          value={c[field] || null}
          onChange={(url) => patch({ [field]: url ?? '' } as Partial<SiteContent>)}
          invalid={!!shown[field]}
          aspect={aspect}
        />
      </div>
      {shown[field] ? <FieldError>{shown[field]}</FieldError> : <p className="mt-1 text-[12px] text-[#7a8196]">{hint}</p>}
    </div>
  );

  /** Small inline input used inside repeated items (commitments, footer links). */
  const itemInput = (
    key: string,
    value: string,
    onChange: (v: string) => void,
    label: string,
    opts: { placeholder?: string; mono?: boolean; rows?: number } = {},
  ) => {
    const id = fid(key);
    const err = shown[key];
    const Comp = opts.rows ? Textarea : Input;
    return (
      <div>
        <FieldLabel htmlFor={id} required>
          {label}
        </FieldLabel>
        <Comp
          id={id}
          value={value}
          rows={opts.rows}
          placeholder={opts.placeholder}
          aria-invalid={!!err || undefined}
          aria-describedby={err ? `${id}-err` : undefined}
          onChange={(e: React.ChangeEvent<HTMLInputElement & HTMLTextAreaElement>) => onChange(e.target.value)}
          onBlur={() => blur(key)}
          className={opts.mono ? 'h-9 rounded-lg font-mono text-[12.5px]' : opts.rows ? 'rounded-lg' : 'h-9 rounded-lg'}
        />
        {err && (
          <div id={`${id}-err`}>
            <FieldError>{err}</FieldError>
          </div>
        )}
      </div>
    );
  };

  const host = domain.replace(/^https?:\/\//, '');

  return (
    <div className="flex flex-col gap-5 p-6">
      {leaveGuard}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-text-main text-[22px] font-bold tracking-tight">Nội dung website</h1>
          <p className="mt-1 text-[13px] text-[#7a8196]">
            Sửa chữ và ảnh trên trang công khai, khung xem trước cập nhật ngay khi bạn gõ. Ô có dấu{' '}
            <span className="text-red-500">*</span> là bắt buộc; ô không bắt buộc để trống sẽ hiện chữ mặc định.
          </p>
        </div>
        <Button asChild variant="outline" size="sm" className="rounded-xl">
          <a href="/" target="_blank" rel="noreferrer">
            <ExternalLink className="mr-1.5 h-4 w-4" /> Xem trang chủ
          </a>
        </Button>
      </div>

      <ErrorSummary items={summaryItems} />

      <MarkedTabs<Tab>
        label="Khu vực trên trang"
        idPrefix="ct"
        value={tab}
        onChange={setTab}
        tabs={[
          {
            value: 'topbar',
            label: TAB_LABEL.topbar,
            icon: <PanelTop className="h-4 w-4" />,
            dirty: tabDirty('topbar'),
            errors: tabErrors.topbar,
          },
          {
            value: 'hero',
            label: TAB_LABEL.hero,
            icon: <LayoutTemplate className="h-4 w-4" />,
            dirty: tabDirty('hero'),
            errors: tabErrors.hero,
          },
          {
            value: 'trust',
            label: TAB_LABEL.trust,
            icon: <ShieldCheck className="h-4 w-4" />,
            dirty: tabDirty('trust'),
            errors: tabErrors.trust,
          },
          {
            value: 'footer',
            label: TAB_LABEL.footer,
            icon: <PanelBottom className="h-4 w-4" />,
            dirty: tabDirty('footer'),
            errors: tabErrors.footer,
          },
          {
            value: 'seo',
            label: TAB_LABEL.seo,
            icon: <Globe className="h-4 w-4" />,
            dirty: tabDirty('seo'),
            errors: tabErrors.seo,
          },
        ]}
      />

      {/* ── Dải trên cùng ── */}
      <TabPanel value="topbar" current={tab} idPrefix="ct">
        <div className="grid gap-5">
          <Panel
            title="Dải chữ trên cùng"
            description="Hai dòng ngắn ở góc phải thanh trên cùng (hiện trên máy tính, ẩn trên điện thoại)."
          >
            <div className="grid gap-4 sm:grid-cols-2">
              {c.topbarRight.map((t, i) => (
                <div key={i}>
                  {itemInput(
                    `topbarRight.${i}`,
                    t,
                    (val) => {
                      const next = [...c.topbarRight] as [string, string];
                      next[i] = val;
                      patch({ topbarRight: next });
                    },
                    `Dòng ${i + 1}`,
                    { placeholder: DEFAULT_CONTENT.topbarRight[i] },
                  )}
                  <p className="mt-1 text-right text-[11.5px] text-[#9aa1b3] tabular-nums">
                    {t.length}/{CONTENT_LIMITS.short}
                  </p>
                </div>
              ))}
            </div>
          </Panel>
          <PreviewFrame url={host}>
            <div className="bg-vca-950 text-gold-200/90 flex items-center justify-between gap-4 px-4 py-2 text-[11px]">
              <span className="truncate tracking-[0.06em]">
                <b className="text-gold-300 font-semibold">{brand}</b>
                <span className="mx-2 text-white/25">/</span>
                {tagline}
              </span>
              <span className="flex shrink-0 items-center gap-3 text-white/60">
                <span>{c.topbarRight[0] || '…'}</span>
                <span className="h-3 w-px bg-white/15" />
                <span>{c.topbarRight[1] || '…'}</span>
              </span>
            </div>
            <div className="border-line flex items-center gap-2 border-b bg-white px-4 py-3 dark:border-white/10 dark:bg-[#0b1324]">
              <img src={logoUrl || '/logo-vca-mark.png'} alt="" className="h-6 w-auto" />
              <span className="text-vca-950 text-[13px] font-semibold dark:text-white">{brand}</span>
            </div>
          </PreviewFrame>
        </div>
      </TabPanel>

      {/* ── Hero ── */}
      <TabPanel value="hero" current={tab} idPrefix="ct">
        <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_440px]">
          <Panel title="Chữ và ảnh hero" description="Khối lớn đầu trang chủ.">
            <div className="grid gap-4">
              {text('heroEyebrow', { max: CONTENT_LIMITS.short })}
              <div className="grid gap-4 sm:grid-cols-2">
                {text('heroTitle', { max: CONTENT_LIMITS.title })}
                {text('heroTitleAccent', { max: CONTENT_LIMITS.title, hint: 'Hiện màu ánh kim ngay sau tiêu đề' })}
              </div>
              {text('heroLede', { max: CONTENT_LIMITS.long, rows: 3 })}
              {image('heroImageUrl', 'Ảnh nằm dưới lớp màu xanh để chữ vẫn dễ đọc. Để trống thì chỉ có nền xanh.', 'aspect-[16/7]')}
            </div>
          </Panel>
          <PreviewFrame url={host}>
            <div className="bg-vca-950 relative isolate overflow-hidden p-5 text-white">
              {c.heroImageUrl && <img src={c.heroImageUrl} alt="" className="absolute inset-0 -z-20 h-full w-full object-cover" />}
              <div className="absolute inset-0 -z-10 bg-[radial-gradient(ellipse_80%_70%_at_78%_0%,#1d3f86e6_0%,#0d2149eb_45%,#081530f2_80%)]" />
              <p className="text-gold-300 mb-2 flex items-center gap-2 text-[9px] font-semibold tracking-[0.24em] uppercase">
                <span className="bg-gold-300/60 h-px w-5" />
                {c.heroEyebrow || DEFAULT_CONTENT.heroEyebrow}
              </p>
              <p className="text-[22px] leading-[1.15] font-semibold">
                {c.heroTitle || '…'} <em className="vca-foil not-italic">{c.heroTitleAccent || DEFAULT_CONTENT.heroTitleAccent}</em>
              </p>
              <p className="mt-3 text-[11.5px] leading-[1.6] text-[#b9c5dd]">{c.heroLede || '…'}</p>
              <div className="mt-4 flex gap-2" aria-hidden>
                <span className="bg-gold-400 text-vca-950 rounded-full px-3 py-1.5 text-[10px] font-semibold">Mở túi ngay</span>
                <span className="rounded-full border border-white/25 px-3 py-1.5 text-[10px]">Xem tỷ lệ</span>
              </div>
            </div>
          </PreviewFrame>
        </div>
      </TabPanel>

      {/* ── Cam kết ── */}
      <TabPanel value="trust" current={tab} idPrefix="ct">
        <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_440px]">
          <Panel
            title="Khối cam kết"
            description={`Tối đa ${CONTENT_LIMITS.trustMax} cam kết. Biểu tượng giữ nguyên theo thứ tự.`}
            actions={
              <Button type="button" variant="ghost" size="sm" onClick={() => patch({ trust: DEFAULT_CONTENT.trust })}>
                <RotateCcw className="mr-1.5 h-4 w-4" /> Dùng 4 cam kết mặc định
              </Button>
            }
          >
            <div className="grid gap-4">
              {text('trustEyebrow', { max: CONTENT_LIMITS.short })}
              {text('trustTitle', { max: CONTENT_LIMITS.title })}
              {text('trustIntro', { max: CONTENT_LIMITS.long, rows: 2 })}
              <div className="grid gap-3 sm:grid-cols-2">
                {c.trust.map((t, i) => (
                  <div key={i} className="border-line rounded-xl border p-4 dark:border-white/10">
                    <div className="mb-2 flex items-center justify-between">
                      <span className="text-text-main text-[13px] font-semibold">Cam kết {i + 1}</span>
                      {c.trust.length > 1 ? (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => patch({ trust: c.trust.filter((_, j) => j !== i) })}
                          aria-label={`Xoá cam kết ${i + 1}`}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      ) : (
                        <span className="text-[11.5px] text-[#9aa1b3]">Cần ít nhất 1 cam kết</span>
                      )}
                    </div>
                    <div className="grid gap-3">
                      {itemInput(
                        `trust.${i}.title`,
                        t.title,
                        (val) => patch({ trust: c.trust.map((x, j) => (j === i ? { ...x, title: val } : x)) }),
                        'Tiêu đề',
                      )}
                      {itemInput(
                        `trust.${i}.body`,
                        t.body,
                        (val) => patch({ trust: c.trust.map((x, j) => (j === i ? { ...x, body: val } : x)) }),
                        'Mô tả',
                        { rows: 3 },
                      )}
                    </div>
                  </div>
                ))}
              </div>
              {c.trust.length < CONTENT_LIMITS.trustMax && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="w-fit"
                  onClick={() => patch({ trust: [...c.trust, { title: '', body: '' }] })}
                >
                  <Plus className="mr-1.5 h-4 w-4" /> Thêm cam kết
                </Button>
              )}
            </div>
          </Panel>
          <PreviewFrame url={host}>
            <div className="dark:bg-vca-900 bg-[#f6f4ef] p-5">
              <p className="text-gold-600 text-[9px] font-semibold tracking-[0.3em] uppercase">
                {c.trustEyebrow || DEFAULT_CONTENT.trustEyebrow}
              </p>
              <p className="text-vca-950 mt-1.5 text-[17px] leading-[1.25] font-semibold dark:text-white">{c.trustTitle || '…'}</p>
              <p className="mt-2 text-[11px] leading-[1.6] text-[#5d6680] dark:text-[#b9c5dd]">
                {c.trustIntro || DEFAULT_CONTENT.trustIntro}
              </p>
              <dl className="mt-4 grid grid-cols-2 gap-3">
                {c.trust.map((t, i) => {
                  const Icon = TRUST_ICONS[i % 4];
                  return (
                    <div key={i} className="flex gap-2">
                      <span className="border-gold-400/50 text-vca-800 dark:text-gold-300 grid h-7 w-7 shrink-0 place-items-center rounded-full border">
                        <Icon className="h-3.5 w-3.5" strokeWidth={1.6} />
                      </span>
                      <div className="min-w-0">
                        <dt className="text-vca-950 text-[11px] font-semibold dark:text-white">{t.title || '…'}</dt>
                        <dd className="mt-0.5 line-clamp-3 text-[10px] leading-[1.5] text-[#5d6680] dark:text-[#b9c5dd]">
                          {t.body || '…'}
                        </dd>
                      </div>
                    </div>
                  );
                })}
              </dl>
            </div>
          </PreviewFrame>
        </div>
      </TabPanel>

      {/* ── Footer ── */}
      <TabPanel value="footer" current={tab} idPrefix="ct">
        <div className="grid gap-5">
          <div className="grid gap-5 xl:grid-cols-2">
            <Panel title="Giới thiệu và dòng cuối trang">
              <div className="grid gap-4">
                {text('footerAbout', { max: CONTENT_LIMITS.long, rows: 3 })}
                {text('copyright', {
                  max: CONTENT_LIMITS.title,
                  hint: `{year} và {brand} tự thay. Đang hiện: ${renderCopyright(c.copyright, brand)}`,
                })}
                {text('disclaimer', { max: CONTENT_LIMITS.title * 2 })}
              </div>
            </Panel>
            <PreviewFrame url={host}>
              <FooterPreview c={c} brand={brand} logoUrl={logoUrl} />
            </PreviewFrame>
          </div>
          <Panel
            title="Các cột link"
            description={`Tối đa ${CONTENT_LIMITS.columns} cột, mỗi cột ${CONTENT_LIMITS.linksPerColumn} link. Đường dẫn bắt đầu bằng / (trang trong web) hoặc https://`}
            actions={
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => patch({ footerColumns: DEFAULT_CONTENT.footerColumns })}
              >
                <RotateCcw className="mr-1.5 h-4 w-4" /> Dùng cột mặc định
              </Button>
            }
          >
            <div className="grid gap-4 lg:grid-cols-3">
              {c.footerColumns.map((col, i) => {
                const setCol = (next: typeof col) => patch({ footerColumns: c.footerColumns.map((x, j) => (j === i ? next : x)) });
                return (
                  <div key={i} className="border-line rounded-xl border p-4 dark:border-white/10">
                    {itemInput(
                      `footerColumns.${i}.title`,
                      col.title,
                      (val) => setCol({ ...col, title: val }),
                      `Tiêu đề cột ${i + 1}`,
                    )}
                    <div className="mt-3 space-y-2">
                      {col.links.map((l, j) => {
                        const base = `footerColumns.${i}.links.${j}`;
                        return (
                          <div key={j} className="rounded-lg bg-[#f7f8fb] p-2.5 dark:bg-white/[0.03]">
                            <div className="mb-1 flex items-center justify-between">
                              <span className="text-[11.5px] font-semibold text-[#7a8196]">Link {j + 1}</span>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                className="h-7 w-7"
                                aria-label={`Xoá link ${l.label || j + 1} ở cột ${i + 1}`}
                                onClick={() => setCol({ ...col, links: col.links.filter((_, k) => k !== j) })}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            </div>
                            <div className="grid gap-2">
                              {itemInput(
                                `${base}.label`,
                                l.label,
                                (val) => setCol({ ...col, links: col.links.map((x, k) => (k === j ? { ...x, label: val } : x)) }),
                                'Tên link',
                              )}
                              {itemInput(
                                `${base}.href`,
                                l.href,
                                (val) => setCol({ ...col, links: col.links.map((x, k) => (k === j ? { ...x, href: val } : x)) }),
                                'Đường dẫn',
                                {
                                  placeholder: '/duong-dan hoặc https://',
                                  mono: true,
                                },
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                    {col.links.length < CONTENT_LIMITS.linksPerColumn && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="mt-3 w-full"
                        onClick={() => setCol({ ...col, links: [...col.links, { label: '', href: '/' }] })}
                      >
                        <Plus className="mr-1.5 h-4 w-4" /> Thêm link
                      </Button>
                    )}
                  </div>
                );
              })}
            </div>
          </Panel>
        </div>
      </TabPanel>

      {/* ── SEO ── */}
      <TabPanel value="seo" current={tab} idPrefix="ct">
        <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_440px]">
          <Panel title="SEO và ảnh khi chia sẻ link">
            <div className="grid gap-4">
              {text('seoDescription', {
                max: 300,
                rows: 3,
                hint:
                  c.seoDescription.length > 160
                    ? `Đang ${c.seoDescription.length} ký tự — Google thường cắt sau khoảng 160 ký tự.`
                    : 'Nên dưới 160 ký tự để Google hiện đủ.',
              })}
              {image(
                'ogImageUrl',
                'Ảnh hiện khi dán link vào Facebook, Zalo, Messenger. Nên dùng cỡ 1200×630. Để trống thì không gửi ảnh.',
                'aspect-[1200/630]',
              )}
            </div>
          </Panel>
          <div className="grid content-start gap-5">
            <PreviewFrame title="Xem trước trên Google">
              <div className="rounded-xl bg-white p-4 font-[arial,sans-serif] dark:bg-[#202124]">
                <div className="flex items-center gap-2">
                  <span className="grid h-7 w-7 place-items-center rounded-full bg-[#f1f3f4] dark:bg-white/10">
                    <img src={logoUrl || '/logo-vca-mark.png'} alt="" className="h-4 w-4 object-contain" />
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-[12px] text-[#202124] dark:text-[#dadce0]">{brand}</span>
                    <span className="block truncate text-[11px] text-[#4d5156] dark:text-[#bdc1c6]">{domain}</span>
                  </span>
                </div>
                <p className="mt-1.5 line-clamp-1 text-[17px] leading-snug text-[#1a0dab] dark:text-[#8ab4f8]">{HOME_TITLE}</p>
                <p className="mt-0.5 line-clamp-2 text-[12.5px] leading-[1.55] text-[#4d5156] dark:text-[#bdc1c6]">
                  {c.seoDescription.length > 160 ? `${c.seoDescription.slice(0, 157)}…` : c.seoDescription || '…'}
                </p>
              </div>
            </PreviewFrame>
            <PreviewFrame title="Xem trước khi chia sẻ (Facebook, Zalo)">
              <div className="border-line overflow-hidden rounded-xl border dark:border-white/10">
                {c.ogImageUrl ? (
                  <img src={c.ogImageUrl} alt="" className="aspect-[1200/630] w-full object-cover" />
                ) : (
                  <div className="grid aspect-[1200/630] place-items-center bg-[#f0f2f5] text-[11.5px] text-[#7a8196] dark:bg-white/5">
                    Chưa có ảnh chia sẻ — link sẽ hiện không có ảnh
                  </div>
                )}
                <div className="bg-[#f0f2f5] px-3 py-2.5 dark:bg-white/[0.06]">
                  <p className="text-[10.5px] text-[#65676b] uppercase dark:text-[#b0b3b8]">{domain.replace(/^https?:\/\//, '')}</p>
                  <p className="line-clamp-1 text-[13.5px] font-semibold text-[#050505] dark:text-[#e4e6eb]">
                    VCA TCG — Túi mù thẻ Pokémon TCG
                  </p>
                  <p className="line-clamp-1 text-[12px] text-[#65676b] dark:text-[#b0b3b8]">{c.seoDescription || '…'}</p>
                </div>
              </div>
            </PreviewFrame>
          </div>
        </div>
      </TabPanel>

      <SaveBar dirty={dirty} saving={saving} onSave={save} onDiscard={discard} saveLabel="Lưu nội dung" />
    </div>
  );
}

function FooterPreview({ c, brand, logoUrl }: { c: SiteContent; brand: string; logoUrl: string }): ReactNode {
  return (
    <div className="bg-vca-950 text-[#c9d2e3]">
      <div className="grid grid-cols-[1.3fr_1fr_1fr_1fr] gap-3 p-4">
        <div>
          <div className="mb-2 flex items-center gap-1.5">
            <span className="grid h-6 place-items-center rounded bg-white px-1">
              <img src={logoUrl || '/logo-vca-mark.png'} alt="" className="h-4 w-auto" />
            </span>
            <span className="text-[11px] font-semibold text-white">{brand}</span>
          </div>
          <p className="line-clamp-5 text-[9.5px] leading-[1.6] text-[#9aa7c0]">{c.footerAbout || '…'}</p>
        </div>
        {c.footerColumns.map((col, i) => (
          <div key={i} className="min-w-0">
            <p className="text-gold-300 mb-1.5 truncate text-[8.5px] font-semibold tracking-[0.18em] uppercase">
              {col.title || '…'}
            </p>
            <ul className="space-y-1">
              {col.links.map((l, j) => (
                <li key={j} className="truncate text-[9.5px] text-[#b4bfd4]">
                  {l.label || '…'}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="flex items-center justify-between gap-2 border-t border-white/[0.08] px-4 py-2 text-[9px] text-[#7f8ca6]">
        <span className="truncate">{renderCopyright(c.copyright || '…', brand)}</span>
        <span className="truncate">{c.disclaimer || DEFAULT_CONTENT.disclaimer}</span>
      </div>
    </div>
  );
}
