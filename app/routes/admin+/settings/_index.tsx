import type { Route } from './+types/_index';
import type { action as settingsAction } from './loader.server';
import type { SummaryItem } from '~/components/admin/settings-kit';
import type { GeneralSettingsInput, SocialKey } from '~/lib/general-settings';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useFetcher } from 'react-router';
import { Building2, ExternalLink, Mail, MapPin, MessageCircle, Phone, Share2 } from 'lucide-react';
import { toast } from 'sonner';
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
import { SocialBubble, SocialGlyph } from '~/components/layout/FloatingActions';
import { Button } from '~/components/ui/button';
import { Input } from '~/components/ui/input';
import { Textarea } from '~/components/ui/textarea';
import { filledSocials, GENERAL_LIMITS, SOCIAL_KEYS, SOCIAL_META, validateGeneralSettings } from '~/lib/general-settings';

export { action, loader } from './loader.server';

export const meta = (_: Route.MetaArgs) => [
  { title: 'Cài đặt chung — Quản trị VCA TCG' },
  { name: 'description', content: 'Thông tin thương hiệu, liên hệ và các kênh mạng xã hội' },
];

const TABS = ['brand', 'contact', 'social'] as const;
type Tab = (typeof TABS)[number];

const FIELD_LABEL: Record<string, string> = {
  name: 'Tên thương hiệu',
  tagline: 'Khẩu hiệu',
  description: 'Mô tả ngắn',
  logoUrl: 'Logo',
  email: 'Email hỗ trợ',
  address: 'Địa chỉ',
  ...Object.fromEntries(SOCIAL_KEYS.map((k) => [`social.${k}`, SOCIAL_META[k].label])),
};

function tabOf(key: string): Tab {
  if (['name', 'tagline', 'description', 'logoUrl'].includes(key)) return 'brand';
  if (['email', 'address', 'social.hotline'].includes(key)) return 'contact';
  return 'social';
}

const fieldId = (key: string) => `gs-${key.replace('.', '-')}`;

export default function SettingsPage({ loaderData }: Route.ComponentProps) {
  const { initial, domain } = loaderData as { initial: GeneralSettingsInput; domain: string };
  const fetcher = useFetcher<typeof settingsAction>();
  const [v, setV] = useState<GeneralSettingsInput>(initial);
  const [tab, setTab] = useUrlTab(TABS, 'brand');
  const [summary, setSummary] = useState(false);
  const saving = fetcher.state !== 'idle';

  // After a save the loader re-runs: show what is stored now.
  const initialKey = JSON.stringify(initial);
  useEffect(() => setV(JSON.parse(initialKey)), [initialKey]);

  const dirty = JSON.stringify(v) !== initialKey;
  const leaveGuard = useLeaveGuard(dirty && !saving);
  const { errors: all } = useMemo(() => ({ errors: validateGeneralSettings(v).errors as Record<string, string | undefined> }), [v]);
  const { shown, blur, showAll, replace } = useShownErrors(all);
  const tabErrors = useTabErrorCounts<Tab>(shown, tabOf);

  const tabDirty = (t: Tab) => {
    const pick = (x: GeneralSettingsInput) =>
      t === 'brand'
        ? [x.name, x.tagline, x.description, x.logoUrl]
        : t === 'contact'
          ? [x.email, x.address, x.social.hotline]
          : SOCIAL_KEYS.filter((k) => k !== 'hotline').map((k) => x.social[k]);
    return JSON.stringify(pick(v)) !== JSON.stringify(pick(initial));
  };

  // Undo after save: the values that were stored before this save.
  const undoSnapshot = useRef<GeneralSettingsInput | null>(null);
  const isUndo = useRef(false);

  useEffect(() => {
    if (fetcher.state !== 'idle' || !fetcher.data) return;
    const res = fetcher.data;
    if (!res.ok) {
      replace(res.errors as Record<string, string>);
      setSummary(true);
      toast.error(res.message, { description: 'Thông tin bạn nhập vẫn được giữ nguyên.' });
      return;
    }
    replace({});
    setSummary(false);
    if (isUndo.current) {
      isUndo.current = false;
      toast.success('Đã khôi phục cài đặt trước đó');
      return;
    }
    const prev = undoSnapshot.current;
    if (prev && res.message !== 'Không có thay đổi nào') {
      toast.success(res.message, {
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

  const save = () => {
    if (!showAll()) {
      setSummary(true);
      const first = Object.keys(all).find((k) => all[k]);
      if (first) {
        setTab(tabOf(first));
        focusField(fieldId(first));
      }
      return;
    }
    setSummary(false);
    undoSnapshot.current = JSON.parse(initialKey);
    fetcher.submit({ payload: JSON.stringify(v) }, { method: 'post' });
  };

  const discard = () => {
    setV(JSON.parse(initialKey));
    replace({});
    setSummary(false);
    toast.info('Đã bỏ các thay đổi chưa lưu');
  };

  const set = <K extends keyof GeneralSettingsInput>(k: K, val: GeneralSettingsInput[K]) => setV((x) => ({ ...x, [k]: val }));
  const setSocial = (k: SocialKey, val: string) => setV((x) => ({ ...x, social: { ...x.social, [k]: val } }));

  const summaryItems: SummaryItem[] = summary
    ? Object.entries(shown).map(([key, message]) => ({
        key,
        label: `${FIELD_LABEL[key] ?? key} (${TAB_LABEL[tabOf(key)]})`,
        message,
        onJump: () => {
          setTab(tabOf(key));
          focusField(fieldId(key));
        },
      }))
    : [];

  const textField = (
    key: 'name' | 'tagline' | 'email' | 'address',
    opts: { required?: boolean; placeholder?: string; max?: number; hint?: string; type?: string; autoComplete?: string },
  ) => {
    const id = fieldId(key);
    const err = shown[key];
    return (
      <div>
        <FieldLabel
          htmlFor={id}
          required={opts.required}
          hint={opts.required ? undefined : '(không bắt buộc)'}
          count={opts.max ? v[key].length : undefined}
          max={opts.max}
        >
          {FIELD_LABEL[key]}
        </FieldLabel>
        <Input
          id={id}
          type={opts.type}
          autoComplete={opts.autoComplete}
          value={v[key]}
          placeholder={opts.placeholder}
          aria-invalid={!!err || undefined}
          aria-describedby={err ? `${id}-err` : opts.hint ? `${id}-hint` : undefined}
          onChange={(e) => set(key, e.target.value)}
          onBlur={() => blur(key)}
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

  const socialField = (k: SocialKey) => {
    const key = `social.${k}`;
    const id = fieldId(key);
    const err = shown[key];
    return (
      <div key={k}>
        <FieldLabel htmlFor={id} hint="(không bắt buộc)">
          <span className="inline-flex items-center gap-2">
            <span className="inline-block h-5 w-5 overflow-hidden rounded-full">
              <SocialBubble k={k} />
            </span>
            {SOCIAL_META[k].label}
          </span>
        </FieldLabel>
        <Input
          id={id}
          type={k === 'hotline' ? 'tel' : 'url'}
          inputMode={k === 'hotline' ? 'tel' : 'url'}
          autoComplete={k === 'hotline' ? 'tel' : 'url'}
          value={v.social[k]}
          placeholder={SOCIAL_META[k].placeholder}
          aria-invalid={!!err || undefined}
          aria-describedby={err ? `${id}-err` : undefined}
          onChange={(e) => setSocial(k, e.target.value)}
          onBlur={() => blur(key)}
          className="rounded-xl"
        />
        {err && (
          <div id={`${id}-err`}>
            <FieldError>{err}</FieldError>
          </div>
        )}
      </div>
    );
  };

  const channels = filledSocials(v.social);
  const host = domain.replace(/^https?:\/\//, '');

  return (
    <div className="flex flex-col gap-5 p-6">
      {leaveGuard}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-text-main text-[22px] font-bold tracking-tight">Cài đặt chung</h1>
          <p className="mt-1 text-[13px] text-[#7a8196]">
            Tên thương hiệu, thông tin liên hệ và các kênh mạng xã hội hiện trên trang web. Ô có dấu{' '}
            <span className="text-red-500">*</span> là bắt buộc.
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
        label="Nhóm cài đặt"
        idPrefix="gs"
        value={tab}
        onChange={setTab}
        tabs={[
          {
            value: 'brand',
            label: TAB_LABEL.brand,
            icon: <Building2 className="h-4 w-4" />,
            dirty: tabDirty('brand'),
            errors: tabErrors.brand,
          },
          {
            value: 'contact',
            label: TAB_LABEL.contact,
            icon: <Phone className="h-4 w-4" />,
            dirty: tabDirty('contact'),
            errors: tabErrors.contact,
          },
          {
            value: 'social',
            label: TAB_LABEL.social,
            icon: <Share2 className="h-4 w-4" />,
            dirty: tabDirty('social'),
            errors: tabErrors.social,
          },
        ]}
      />

      <TabPanel value="brand" current={tab} idPrefix="gs">
        <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_440px]">
          <Panel title="Thương hiệu" description="Hiện ở thanh trên cùng, đầu trang, chân trang và khi chia sẻ link.">
            <div className="grid gap-4">
              {textField('name', {
                required: true,
                placeholder: 'VCA TCG',
                max: GENERAL_LIMITS.name,
                autoComplete: 'organization',
              })}
              {textField('tagline', {
                placeholder: 'Mystery Card Club · Sưu tầm thẻ Pokémon TCG',
                max: GENERAL_LIMITS.tagline,
                hint: 'Hiện cạnh tên thương hiệu trên thanh trên cùng',
              })}
              <div>
                <FieldLabel
                  htmlFor={fieldId('description')}
                  hint="(không bắt buộc)"
                  count={v.description.length}
                  max={GENERAL_LIMITS.description}
                >
                  Mô tả ngắn
                </FieldLabel>
                <Textarea
                  id={fieldId('description')}
                  rows={3}
                  value={v.description}
                  aria-invalid={!!shown.description || undefined}
                  onChange={(e) => set('description', e.target.value)}
                  onBlur={() => blur('description')}
                  placeholder="Nền tảng xác thực, thẩm định và giao dịch thẻ sưu tầm tại Việt Nam."
                  className="rounded-xl"
                />
                <FieldError>{shown.description}</FieldError>
              </div>
              <div>
                <FieldLabel htmlFor={fieldId('logoUrl')} hint="(không bắt buộc — để trống dùng logo VCA)">
                  Logo
                </FieldLabel>
                <div className="max-w-[260px]">
                  <ImageDropzone
                    id={fieldId('logoUrl')}
                    value={v.logoUrl || null}
                    onChange={(url) => set('logoUrl', url ?? '')}
                    invalid={!!shown.logoUrl}
                    aspect="aspect-[3/2]"
                    hint="PNG nền trong suốt"
                  />
                </div>
                <FieldError>{shown.logoUrl}</FieldError>
              </div>
            </div>
          </Panel>
          <PreviewFrame url={host}>
            <div className="bg-vca-950 text-gold-200/90 px-3 py-1.5 text-[10px]">
              <b className="text-gold-300 font-semibold">{v.name || 'Tên thương hiệu'}</b>
              {v.tagline && (
                <>
                  <span className="mx-1.5 text-white/25">/</span>
                  {v.tagline}
                </>
              )}
            </div>
            <div className="border-line flex items-center gap-2.5 border-b bg-white px-3 py-2.5 dark:border-white/10 dark:bg-[#0b1324]">
              <span className="ring-line grid h-8 place-items-center rounded-md bg-white px-1 ring-1">
                <img src={v.logoUrl || '/logo-vca-mark.png'} alt="" className="h-6 w-auto object-contain" />
              </span>
              <span className="text-vca-950 truncate text-[14px] font-semibold dark:text-white">{v.name || 'Tên thương hiệu'}</span>
              <span className="ml-auto flex gap-2 text-[10px] text-[#7a8196]">
                <span>Túi mù</span>
                <span>Thẩm định</span>
                <span>Cửa hàng</span>
              </span>
            </div>
            <div className="bg-[#f7f8fb] px-3 py-4 text-[11px] text-[#5f6a80] dark:bg-white/[0.03]">
              {v.description || 'Mô tả ngắn sẽ hiện ở đây.'}
            </div>
          </PreviewFrame>
        </div>
      </TabPanel>

      <TabPanel value="contact" current={tab} idPrefix="gs">
        <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_440px]">
          <Panel title="Liên hệ" description="Hiện ở chân trang. Hotline còn hiện thành nút gọi nổi ở góc phải màn hình.">
            <div className="grid gap-4">
              {textField('email', { required: true, type: 'email', autoComplete: 'email', placeholder: 'hotro@vcatcg.vn' })}
              {socialField('hotline')}
              {textField('address', {
                placeholder: 'Tầng 5, 12 Nguyễn Huệ, Q.1, TP.HCM',
                max: GENERAL_LIMITS.address,
                autoComplete: 'street-address',
              })}
            </div>
          </Panel>
          <PreviewFrame hint="Chân trang">
            <div className="bg-vca-950 rounded-xl p-4 text-[12px] text-[#c9d2e3]">
              <p className="mb-3 text-[13px] font-semibold text-white">{v.name || 'Tên thương hiệu'}</p>
              <dl className="space-y-1.5">
                {[
                  {
                    show: !!channels.find((c) => c.key === 'hotline'),
                    icon: <Phone className="h-3.5 w-3.5" />,
                    k: 'Hotline',
                    val: v.social.hotline,
                  },
                  { show: !!v.email.trim(), icon: <Mail className="h-3.5 w-3.5" />, k: 'Email', val: v.email },
                  { show: !!v.address.trim(), icon: <MapPin className="h-3.5 w-3.5" />, k: 'Địa chỉ', val: v.address },
                ]
                  .filter((r) => r.show)
                  .map((r) => (
                    <div key={r.k} className="flex gap-2">
                      <dt className="flex w-20 shrink-0 items-center gap-1.5 text-[#7f8ca6]">
                        {r.icon} {r.k}
                      </dt>
                      <dd className="text-white">{r.val}</dd>
                    </div>
                  ))}
              </dl>
              {!v.email.trim() && !v.address.trim() && !channels.find((c) => c.key === 'hotline') && (
                <p className="text-[#7f8ca6]">Chưa có thông tin liên hệ nào để hiện.</p>
              )}
            </div>
          </PreviewFrame>
        </div>
      </TabPanel>

      <TabPanel value="social" current={tab} idPrefix="gs">
        <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_440px]">
          <Panel
            title="Mạng xã hội & chat"
            description="Chỉ những kênh bạn điền mới hiện trên trang web: nút liên hệ nổi ở góc phải và biểu tượng ở chân trang. Để trống là ẩn."
          >
            <div className="grid gap-4 sm:grid-cols-2">{SOCIAL_KEYS.filter((k) => k !== 'hotline').map(socialField)}</div>
            <p className="mt-4 text-[12px] text-[#7a8196]">Link phải bắt đầu bằng https://. Hotline sửa ở thẻ Liên hệ.</p>
          </Panel>
          <PreviewFrame hint={`${channels.length} kênh đang hiện`}>
            <div className="border-line relative h-[300px] overflow-hidden rounded-xl border bg-[#f7f8fb] dark:border-white/10 dark:bg-white/[0.03]">
              <div className="space-y-2 p-4" aria-hidden>
                <div className="h-3 w-2/3 rounded bg-[#e3e7ef] dark:bg-white/10" />
                <div className="h-3 w-1/2 rounded bg-[#e3e7ef] dark:bg-white/10" />
                <div className="h-20 rounded-lg bg-[#e9edf4] dark:bg-white/5" />
              </div>
              <div className="absolute right-3 bottom-[64px] flex flex-col items-center gap-2">
                {channels.length === 0 && (
                  <span className="rounded-lg bg-white px-2 py-1 text-[11px] text-[#7a8196] shadow-xs dark:bg-white/10">
                    Chưa có kênh nào — không hiện nút
                  </span>
                )}
                {channels.length > 3 ? (
                  <>
                    {channels.map((c) => (
                      <span key={c.key} className="h-8 w-8" title={c.label}>
                        <SocialBubble k={c.key} />
                      </span>
                    ))}
                    <span
                      className="bg-vca-800 grid h-9 w-9 place-items-center rounded-full text-white"
                      title="Nút Liên hệ (bấm để mở danh sách)"
                    >
                      <MessageCircle className="h-4 w-4" />
                    </span>
                  </>
                ) : (
                  channels.map((c) => (
                    <span key={c.key} className="h-9 w-9" title={c.label}>
                      <SocialBubble k={c.key} />
                    </span>
                  ))
                )}
              </div>
              <div className="bg-vca-950 absolute inset-x-0 bottom-0 flex items-center gap-2 px-3 py-2.5">
                <span className="mr-auto text-[10px] text-[#7f8ca6]">Chân trang</span>
                {channels
                  .filter((c) => c.key !== 'hotline')
                  .map((c) => (
                    <span
                      key={c.key}
                      className="grid h-6 w-6 place-items-center overflow-hidden rounded-md bg-white/[0.07] text-white/80 ring-1 ring-white/10"
                    >
                      <SocialGlyph k={c.key} className={c.key === 'zalo' || c.key === 'messenger' ? 'h-5 w-5' : 'h-3.5 w-3.5'} />
                    </span>
                  ))}
              </div>
            </div>
            {channels.length > 3 && (
              <p className="mt-2 text-[11.5px] text-[#7a8196]">
                Có hơn 3 kênh: trên trang web các kênh gom sau một nút “Liên hệ”, khách bấm để mở.
              </p>
            )}
          </PreviewFrame>
        </div>
      </TabPanel>

      <SaveBar dirty={dirty} saving={saving} onSave={save} onDiscard={discard} saveLabel="Lưu cài đặt" />
    </div>
  );
}

const TAB_LABEL: Record<Tab, string> = { brand: 'Thương hiệu', contact: 'Liên hệ', social: 'Mạng xã hội & chat' };
