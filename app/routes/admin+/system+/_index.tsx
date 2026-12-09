import type { ReactNode } from 'react';
import type { Route } from './+types/_index';
import type { SystemConfigInput } from '~/lib/system-config';
import { useEffect, useMemo, useRef, useState } from 'react';
import { data, useFetcher } from 'react-router';
import { Gift, Globe, Package, ShieldCheck, Snowflake, ToggleRight, Truck } from 'lucide-react';
import { toast } from 'sonner';
import { getDb } from '~/.server/db';
import { requireSuperadminSession } from '~/.server/guard';
import { recordAuditLog } from '~/.server/services/audit-log.service';
import { getAllSettings, getSiteSettings, updateSettingsMap } from '~/.server/services/settings.service';
import { FieldError, FieldLabel, Panel } from '~/components/admin/kit';
import {
  ErrorSummary,
  focusField,
  MarkedTabs,
  SaveBar,
  TabPanel,
  useLeaveGuard,
  useShownErrors,
  useTabErrorCounts,
  useUrlTab,
} from '~/components/admin/settings-kit';
import { ConfirmDialog } from '~/components/ui/confirm-dialog';
import { Input } from '~/components/ui/input';
import { Switch } from '~/components/ui/switch';
import { parseIntLoose, validateSystemConfig } from '~/lib/system-config';
import { formatVnd } from '~/lib/wallet';

export async function loader({ request, context }: Route.LoaderArgs) {
  const { headers } = await requireSuperadminSession(request, context);
  const db = getDb(context);
  const [raw, site] = await Promise.all([getAllSettings(db), getSiteSettings(db)]);
  const initial: SystemConfigInput = {
    domain: site.site.domain,
    deliveryFee: raw['mystery.delivery_fee'] ?? '30000',
    deliveryMinCards: raw['mystery.delivery_min_cards'] ?? '1',
    slaDays: String(site.grading.slaDays),
    shop: site.features.shop,
    grading: site.features.grading,
    mysteryOpen: site.features.mysteryOpen,
    xmas: site.features.xmas,
  };
  return data({ initial }, headers ? { headers } : undefined);
}

export async function action({ request, context }: Route.ActionArgs) {
  const { user } = await requireSuperadminSession(request, context);
  let input: SystemConfigInput;
  try {
    input = JSON.parse(String((await request.formData()).get('payload') ?? ''));
  } catch {
    return data(
      { ok: false as const, errors: {} as Record<string, string>, message: 'Dữ liệu gửi lên không hợp lệ' },
      { status: 400 },
    );
  }
  const { updates, errors } = validateSystemConfig(input);
  if (Object.keys(errors).length) {
    return data(
      { ok: false as const, errors: errors as Record<string, string>, message: 'Vui lòng sửa các ô báo lỗi' },
      { status: 400 },
    );
  }
  const db = getDb(context);
  const before = await getAllSettings(db);
  const changed = Object.entries(updates).filter(([k, v]) => (before[k] ?? '') !== v);
  if (changed.length) {
    await updateSettingsMap(db, Object.fromEntries(changed));
    await recordAuditLog(db as any, {
      actorId: user.id,
      actorEmail: user.email,
      action: 'SYSTEM_SETTINGS_UPDATED',
      resource: 'settings',
      summary: `Cập nhật cấu hình hệ thống: ${changed.map(([k]) => k).join(', ')}`,
      metadata: Object.fromEntries(changed.map(([k, v]) => [k, { from: before[k] ?? null, to: v }])),
      ip: request.headers.get('cf-connecting-ip'),
    });
  }
  return data({
    ok: true as const,
    errors: {} as Record<string, string>,
    message: changed.length ? 'Đã lưu cấu hình hệ thống' : 'Không có thay đổi nào',
  });
}

export const meta: Route.MetaFunction = () => [{ title: 'Cấu hình hệ thống — Quản trị VCA TCG' }];

const TABS = ['features', 'delivery', 'domain', 'grading'] as const;
type Tab = (typeof TABS)[number];
const TAB_LABEL: Record<Tab, string> = { features: 'Tính năng', delivery: 'Giao thẻ', domain: 'Tên miền', grading: 'Thẩm định' };
const FIELD_TAB: Record<string, Tab> = {
  domain: 'domain',
  deliveryFee: 'delivery',
  deliveryMinCards: 'delivery',
  slaDays: 'grading',
  xmas: 'features',
};
const FIELD_LABEL: Record<string, string> = {
  domain: 'Tên miền chính',
  deliveryFee: 'Phí giao mỗi đơn',
  deliveryMinCards: 'Số thẻ tối thiểu mỗi đơn',
  slaDays: 'Thời gian cam kết trả kết quả',
  xmas: 'Trang trí Noel',
};

type FeatureKey = 'shop' | 'grading' | 'mysteryOpen';
const FEATURES: { key: FeatureKey; label: string; hint: string; offEffect: string; icon: ReactNode }[] = [
  {
    key: 'shop',
    label: 'Cửa hàng',
    hint: 'Sản phẩm, giỏ hàng, thanh toán đơn hàng',
    offEffect: 'Menu Cửa hàng biến mất, trang sản phẩm/giỏ hàng chuyển về trang chủ và khách không đặt đơn mới được.',
    icon: <Package className="h-4 w-4" />,
  },
  {
    key: 'grading',
    label: 'Dịch vụ thẩm định',
    hint: 'Trang thẩm định và gửi hồ sơ mới',
    offEffect: 'Menu Thẩm định biến mất và khách không gửi hồ sơ thẩm định mới được. Hồ sơ đang xử lý không bị ảnh hưởng.',
    icon: <ShieldCheck className="h-4 w-4" />,
  },
  {
    key: 'mysteryOpen',
    label: 'Mở túi mù',
    hint: 'Tắt thì khách vẫn xem túi nhưng nút mở báo tạm ngưng',
    offEffect: 'Khách vẫn xem được túi mù nhưng không mở được lượt nào cho tới khi bật lại.',
    icon: <Gift className="h-4 w-4" />,
  },
];

export default function SystemConfigPage({ loaderData }: Route.ComponentProps) {
  const { initial } = loaderData as { initial: SystemConfigInput };
  const fetcher = useFetcher<typeof action>();
  const flagFetcher = useFetcher<typeof action>();
  const [v, setV] = useState<SystemConfigInput>(initial);
  const [tab, setTab] = useUrlTab(TABS, 'features');
  const [summary, setSummary] = useState(false);
  const [confirmOff, setConfirmOff] = useState<FeatureKey | null>(null);
  const saving = fetcher.state !== 'idle';

  const initialKey = JSON.stringify(initial);
  // Keep typed-but-unsaved form fields when only a feature flag changed on the server.
  useEffect(() => {
    setV((x) => ({ ...x, shop: initial.shop, grading: initial.grading, mysteryOpen: initial.mysteryOpen, xmas: initial.xmas }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialKey]);
  // After a form save (or its undo) the stored values are the truth again.
  useEffect(() => {
    if (fetcher.state === 'idle' && fetcher.data?.ok) setV(JSON.parse(initialKey));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialKey]);

  const formKeys = ['domain', 'deliveryFee', 'deliveryMinCards', 'slaDays'] as const;
  const dirtyTab = (t: Tab) => formKeys.some((k) => FIELD_TAB[k] === t && v[k] !== initial[k]);
  const dirty = formKeys.some((k) => v[k] !== initial[k]);
  const leaveGuard = useLeaveGuard(dirty && !saving);

  const all = useMemo(() => validateSystemConfig(v).errors as Record<string, string | undefined>, [v]);
  const { shown, blur, showAll, replace } = useShownErrors(all);
  const tabErrors = useTabErrorCounts<Tab>(shown, (k) => FIELD_TAB[k]);

  const undoForm = useRef<SystemConfigInput | null>(null);
  const isUndo = useRef(false);

  const handle = (
    res: { ok: boolean; message: string; errors?: Record<string, string> } | undefined,
    prev: SystemConfigInput | null,
    again: () => void,
  ) => {
    if (!res) return;
    if (!res.ok) {
      replace(res.errors ?? {});
      setSummary(!!res.errors && Object.keys(res.errors).length > 0);
      toast.error(res.message, {
        description: 'Thông tin bạn nhập vẫn được giữ nguyên.',
        action: { label: 'Thử lại', onClick: again },
      });
      return;
    }
    replace({});
    setSummary(false);
    if (isUndo.current) {
      isUndo.current = false;
      toast.success('Đã khôi phục cấu hình trước đó');
      return;
    }
    if (res.message === 'Không có thay đổi nào' || !prev) return void toast.info(res.message);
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
  };

  useEffect(() => {
    if (fetcher.state === 'idle' && fetcher.data) handle(fetcher.data, undoForm.current, save);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fetcher.state, fetcher.data]);
  useEffect(() => {
    if (flagFetcher.state === 'idle' && flagFetcher.data) handle(flagFetcher.data, undoForm.current, () => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flagFetcher.state, flagFetcher.data]);

  function save() {
    if (!showAll()) {
      setSummary(true);
      const first = formKeys.find((k) => all[k]);
      if (first) {
        setTab(FIELD_TAB[first]);
        focusField(`sys-${first}`);
      }
      return;
    }
    undoForm.current = initial;
    // Form save never touches feature flags: send the stored flags.
    fetcher.submit(
      {
        payload: JSON.stringify({
          ...v,
          shop: initial.shop,
          grading: initial.grading,
          mysteryOpen: initial.mysteryOpen,
          xmas: initial.xmas,
        }),
      },
      { method: 'post' },
    );
  }

  /** Feature flags take effect right away (stored form values are reused, unsaved edits stay local). */
  function applyFlag(patch: Partial<SystemConfigInput>) {
    undoForm.current = initial;
    flagFetcher.submit({ payload: JSON.stringify({ ...initial, ...patch }) }, { method: 'post' });
  }

  const pending =
    flagFetcher.state !== 'idle' && flagFetcher.formData
      ? (JSON.parse(String(flagFetcher.formData.get('payload'))) as SystemConfigInput)
      : null;
  const flags = pending ?? initial;

  const text = (
    k: (typeof formKeys)[number],
    opts: { placeholder?: string; suffix?: string; hint?: ReactNode; numeric?: boolean },
  ) => {
    const id = `sys-${k}`;
    const err = shown[k];
    return (
      <div>
        <FieldLabel htmlFor={id} required>
          {FIELD_LABEL[k]}
        </FieldLabel>
        <div className="relative max-w-[360px]">
          <Input
            id={id}
            value={String(v[k])}
            placeholder={opts.placeholder}
            inputMode={opts.numeric ? 'numeric' : undefined}
            aria-invalid={!!err || undefined}
            aria-describedby={err ? `${id}-err` : `${id}-hint`}
            onChange={(e) => setV((x) => ({ ...x, [k]: e.target.value }))}
            onBlur={() => blur(k)}
            className={opts.suffix ? 'rounded-xl pr-14' : 'rounded-xl'}
          />
          {opts.suffix && (
            <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-[12px] text-[#7a8196]">
              {opts.suffix}
            </span>
          )}
        </div>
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

  const fee = parseIntLoose(v.deliveryFee);
  const minCards = parseIntLoose(v.deliveryMinCards);
  const sla = parseIntLoose(v.slaDays);
  const confirming = FEATURES.find((f) => f.key === confirmOff);

  return (
    <div className="flex flex-col gap-5 p-6">
      {leaveGuard}
      <div>
        <h1 className="text-text-main text-[22px] font-bold tracking-tight">Cấu hình hệ thống</h1>
        <p className="mt-1 text-[13px] text-[#7a8196]">
          Chỉ quản trị hệ thống thấy trang này, mọi thay đổi đều được ghi vào nhật ký. Hạn mức nạp ví và tài khoản ngân hàng nằm ở
          mục Thanh toán VietQR. Ô có dấu <span className="text-red-500">*</span> là bắt buộc.
        </p>
      </div>

      <ErrorSummary
        items={
          summary
            ? Object.entries(shown).map(([k, message]) => ({
                key: k,
                label: `${FIELD_LABEL[k] ?? k} (${TAB_LABEL[FIELD_TAB[k] ?? 'features']})`,
                message,
                onJump: () => {
                  setTab(FIELD_TAB[k] ?? 'features');
                  focusField(`sys-${k}`);
                },
              }))
            : []
        }
      />

      <MarkedTabs<Tab>
        label="Nhóm cấu hình"
        idPrefix="sys"
        value={tab}
        onChange={setTab}
        tabs={[
          { value: 'features', label: TAB_LABEL.features, icon: <ToggleRight className="h-4 w-4" /> },
          {
            value: 'delivery',
            label: TAB_LABEL.delivery,
            icon: <Truck className="h-4 w-4" />,
            dirty: dirtyTab('delivery'),
            errors: tabErrors.delivery,
          },
          {
            value: 'domain',
            label: TAB_LABEL.domain,
            icon: <Globe className="h-4 w-4" />,
            dirty: dirtyTab('domain'),
            errors: tabErrors.domain,
          },
          {
            value: 'grading',
            label: TAB_LABEL.grading,
            icon: <ShieldCheck className="h-4 w-4" />,
            dirty: dirtyTab('grading'),
            errors: tabErrors.grading,
          },
        ]}
      />

      <TabPanel value="features" current={tab} idPrefix="sys">
        <Panel
          title="Tính năng đang mở"
          description="Bật/tắt có hiệu lực ngay. Tắt là chặn thật: ẩn menu, trang chuyển về trang chủ và hệ thống từ chối thao tác."
        >
          <div className="divide-line border-line divide-y rounded-xl border dark:divide-white/10 dark:border-white/10">
            {FEATURES.map((f) => {
              const on = flags[f.key];
              return (
                <label key={f.key} className="flex cursor-pointer items-center justify-between gap-4 p-4">
                  <span className="flex items-start gap-3">
                    <span className="bg-vca-50 text-vca-700 dark:text-gold-300 mt-0.5 grid h-8 w-8 place-items-center rounded-lg dark:bg-white/10">
                      {f.icon}
                    </span>
                    <span>
                      <span className="text-text-main block text-[13.5px] font-semibold">
                        {f.label}
                        <span
                          className={`ml-2 rounded-full px-2 py-0.5 text-[10.5px] font-bold ${on ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300' : 'bg-red-50 text-red-600 dark:bg-red-500/10 dark:text-red-300'}`}
                        >
                          {on ? 'Đang mở' : 'Đang tắt'}
                        </span>
                      </span>
                      <span className="block text-[12px] text-[#7a8196]">{f.hint}</span>
                    </span>
                  </span>
                  <Switch
                    checked={on}
                    disabled={flagFetcher.state !== 'idle'}
                    onCheckedChange={(c) => (c ? applyFlag({ [f.key]: true }) : setConfirmOff(f.key))}
                    aria-label={`${f.label}: ${on ? 'đang mở' : 'đang tắt'}`}
                  />
                </label>
              );
            })}
            <div className="flex flex-wrap items-center justify-between gap-4 p-4">
              <div className="flex items-start gap-3">
                <span className="bg-vca-50 text-vca-700 dark:text-gold-300 mt-0.5 grid h-8 w-8 place-items-center rounded-lg dark:bg-white/10">
                  <Snowflake className="h-4 w-4" />
                </span>
                <div>
                  <div className="text-text-main text-[13.5px] font-semibold">Trang trí Noel</div>
                  <p className="text-[12px] text-[#7a8196]">“Tự động” bật từ 1/12 đến 6/1</p>
                </div>
              </div>
              <div
                role="radiogroup"
                aria-label="Trang trí Noel"
                className="inline-flex rounded-lg bg-[#f1f3f7] p-1 dark:bg-white/[0.06]"
              >
                {(
                  [
                    ['auto', 'Tự động'],
                    ['on', 'Luôn bật'],
                    ['off', 'Tắt'],
                  ] as const
                ).map(([val, label]) => (
                  <button
                    key={val}
                    type="button"
                    role="radio"
                    aria-checked={flags.xmas === val}
                    disabled={flagFetcher.state !== 'idle'}
                    onClick={() => flags.xmas !== val && applyFlag({ xmas: val })}
                    className={`cursor-pointer rounded-md px-3 py-1.5 text-[12px] font-semibold transition ${
                      flags.xmas === val
                        ? 'text-vca-900 bg-white shadow-xs dark:bg-white/15 dark:text-white'
                        : 'hover:text-text-main text-[#7a8196]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </Panel>
      </TabPanel>

      <TabPanel value="delivery" current={tab} idPrefix="sys">
        <Panel title="Giao thẻ túi mù" description="Áp dụng khi khách yêu cầu giao thẻ thật từ bộ sưu tập.">
          <div className="grid gap-4 sm:grid-cols-2">
            {text('deliveryFee', {
              suffix: '₫',
              numeric: true,
              placeholder: '30000',
              hint: fee !== null && fee >= 0 ? `= ${formatVnd(fee)} mỗi đơn${fee === 0 ? ' (miễn phí)' : ''}` : undefined,
            })}
            {text('deliveryMinCards', {
              suffix: 'thẻ',
              numeric: true,
              placeholder: '1',
              hint: 'Khách phải chọn ít nhất số thẻ này mới tạo được đơn giao',
            })}
          </div>
          {fee !== null && minCards !== null && !all.deliveryFee && !all.deliveryMinCards && (
            <p className="mt-4 rounded-xl bg-[#f7f8fb] p-3 text-[12.5px] text-[#5f6a80] dark:bg-white/[0.03]">
              Khách sẽ thấy: “Phí giao {formatVnd(fee)} · tối thiểu {minCards} thẻ mỗi đơn”.
            </p>
          )}
        </Panel>
      </TabPanel>

      <TabPanel value="domain" current={tab} idPrefix="sys">
        <Panel title="Tên miền" description="Dùng để tạo link chia sẻ, mã QR chứng nhận và thẻ SEO.">
          {text('domain', {
            placeholder: 'https://vcatcg.vn',
            hint: `Ví dụ link chứng nhận: ${(v.domain || 'https://vcatcg.vn').replace(/\/+$/, '')}/verify/VCA123456`,
          })}
        </Panel>
      </TabPanel>

      <TabPanel value="grading" current={tab} idPrefix="sys">
        <Panel title="Thẩm định" description="Cam kết thời gian xử lý hồ sơ thẩm định.">
          {text('slaDays', {
            suffix: 'ngày',
            numeric: true,
            placeholder: '7',
            hint: sla !== null && sla > 0 ? `Khách sẽ thấy: “Trả kết quả trong ${sla} ngày làm việc”.` : undefined,
          })}
        </Panel>
      </TabPanel>

      {tab !== 'features' && (
        <SaveBar
          dirty={dirty}
          saving={saving}
          onSave={save}
          onDiscard={() => {
            setV((x) => ({
              ...x,
              domain: initial.domain,
              deliveryFee: initial.deliveryFee,
              deliveryMinCards: initial.deliveryMinCards,
              slaDays: initial.slaDays,
            }));
            replace({});
            setSummary(false);
            toast.info('Đã bỏ các thay đổi chưa lưu');
          }}
          saveLabel="Lưu cấu hình"
        />
      )}

      <ConfirmDialog
        open={!!confirming}
        onOpenChange={(o) => !o && setConfirmOff(null)}
        title={`Tắt ${confirming?.label.toLowerCase() ?? ''}?`}
        description={confirming?.offEffect ?? ''}
        confirmLabel={`Tắt ${confirming?.label.toLowerCase() ?? ''}`}
        cancelLabel="Giữ nguyên"
        variant="destructive"
        onConfirm={() => {
          if (confirming) applyFlag({ [confirming.key]: false });
          setConfirmOff(null);
        }}
      />
    </div>
  );
}
