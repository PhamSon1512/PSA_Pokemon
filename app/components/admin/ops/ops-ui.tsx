import type { ReactNode } from 'react';
import type { OpsActionResult } from './action-result';
import { useEffect, useRef, useState } from 'react';
import {
  isRouteErrorResponse,
  useFetcher,
  useLocation,
  useNavigation,
  useRevalidator,
  useRouteError,
  useSearchParams,
} from 'react-router';
import { AlertTriangle, Check, Loader2, RefreshCw, Search, UserRound, X } from 'lucide-react';
import { useDebounced } from '~/components/admin/kit';
import { ListSearch } from '~/components/ui/list-controls';
import { Popover, PopoverContent, PopoverTrigger } from '~/components/ui/popover';
import { cn } from '~/lib/utils';
import { formatVnd } from '~/lib/wallet';

/**
 * Building blocks for the operations pages (Đơn giao thẻ, Duyệt nạp ví, Chứng nhận):
 * URL-driven list state with auto search, KPI strip, table skeleton, action runner, error block.
 */

/* ───────────── Formatting ───────────── */

export function fmtDateTime(v: unknown) {
  if (!v) return '—';
  const d = new Date(v as any);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' });
}

export function fmtDate(v: unknown) {
  if (!v) return '—';
  const d = new Date(v as any);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleDateString('vi-VN');
}

/* ───────────── URL list state ───────────── */

export const OPS_PAGE_SIZES = [10, 20, 50, 100];

/**
 * q / status / page / size live in the URL (shareable, survives reload).
 * The search box updates the URL ~300ms after the admin stops typing.
 */
export function useUrlList(defaults: { status?: string; size?: number } = {}) {
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const status = params.get('status') ?? defaults.status ?? 'all';
  const page = Math.max(1, Number(params.get('page')) || 1);
  const size = OPS_PAGE_SIZES.includes(Number(params.get('size'))) ? Number(params.get('size')) : (defaults.size ?? 20);
  const [search, setSearch] = useState(q);
  const debounced = useDebounced(search, 300);

  const patch = (next: Record<string, string | null>) =>
    setParams(
      (prev) => {
        const p = new URLSearchParams(prev);
        for (const [k, v] of Object.entries(next)) {
          if (v == null || v === '') p.delete(k);
          else p.set(k, v);
        }
        return p;
      },
      { replace: true, preventScrollReset: true },
    );

  useEffect(() => {
    if (debounced.trim() !== q) patch({ q: debounced.trim() || null, page: null });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debounced]);
  // Back/forward or "reset filters" changes the URL: mirror it in the box.
  useEffect(() => {
    if (q !== debounced.trim()) setSearch(q);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  return {
    q,
    status,
    page,
    size,
    search,
    setSearch,
    setStatus: (s: string) => patch({ status: s === (defaults.status ?? 'all') ? null : s, page: null }),
    setPage: (p: number) => patch({ page: p <= 1 ? null : String(p) }),
    setSize: (n: number) => patch({ size: String(n), page: null }),
    reset: () => {
      setSearch('');
      patch({ q: null, status: null, page: null });
    },
    hasFilters: Boolean(q) || status !== (defaults.status ?? 'all'),
  };
}

/** True while the list is reloading because of a filter / page change (not an action). */
export function useListLoading() {
  const nav = useNavigation();
  const loc = useLocation();
  return nav.state === 'loading' && nav.location?.pathname === loc.pathname;
}

/* ───────────── Action runner ───────────── */

/**
 * Posts JSON to the page's own action and resolves with its OpsActionResult.
 * The loader revalidates automatically afterwards.
 */
export function useOpsAction() {
  const fetcher = useFetcher<OpsActionResult>();
  const resolver = useRef<((r: OpsActionResult) => void) | null>(null);
  useEffect(() => {
    if (fetcher.state === 'idle' && resolver.current) {
      const r = resolver.current;
      resolver.current = null;
      r(fetcher.data ?? { ok: false, message: 'Mất kết nối tới máy chủ, vui lòng thử lại' });
    }
  }, [fetcher.state, fetcher.data]);
  const run = (payload: Record<string, unknown>) =>
    new Promise<OpsActionResult>((resolve) => {
      resolver.current = resolve;
      fetcher.submit(payload as any, { method: 'post', encType: 'application/json' });
    });
  return { run, busy: fetcher.state !== 'idle' };
}

/* ───────────── Page header & KPI strip ───────────── */

export function OpsHeader({
  icon,
  title,
  description,
  actions,
}: {
  icon: ReactNode;
  title: string;
  description: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-text-main flex items-center gap-2 text-xl font-bold tracking-tight dark:text-white">
          <span className="bg-vca-50 text-vca-700 dark:text-gold-300 grid h-9 w-9 place-items-center rounded-xl dark:bg-white/10">
            {icon}
          </span>
          {title}
        </h1>
        <p className="mt-1 max-w-2xl text-[13px] text-[#7a8196]">{description}</p>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export type Kpi = {
  key: string;
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  tone?: 'warning' | 'info' | 'success' | 'danger' | 'neutral' | 'brand';
  /** Clicking the card filters the table by this status. */
  onClick?: () => void;
  active?: boolean;
};

const KPI_TONE: Record<NonNullable<Kpi['tone']>, string> = {
  warning: 'bg-amber-500',
  info: 'bg-sky-500',
  success: 'bg-emerald-500',
  danger: 'bg-red-500',
  neutral: 'bg-gray-400',
  brand: 'bg-vca-700 dark:bg-gold-400',
};

export function KpiStrip({ items }: { items: Kpi[] }) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-[repeat(auto-fit,minmax(150px,1fr))]">
      {items.map((k) => {
        const body = (
          <>
            <span className="flex items-center gap-1.5 text-[12px] font-medium text-[#7a8196]">
              <span className={cn('h-2 w-2 rounded-full', KPI_TONE[k.tone ?? 'neutral'])} />
              {k.label}
            </span>
            <span className="text-text-main mt-1 block text-[20px] leading-tight font-bold tabular-nums dark:text-white">
              {k.value}
            </span>
            {k.sub && <span className="mt-0.5 block truncate text-[11.5px] text-[#9aa1b3] tabular-nums">{k.sub}</span>}
          </>
        );
        const cls = cn(
          'rounded-2xl border bg-white px-4 py-3 text-left transition dark:bg-[#171c22]',
          k.active ? 'border-vca-500 ring-vca-500/15 dark:border-gold-400 ring-2' : 'border-line dark:border-white/10',
        );
        return k.onClick ? (
          <button
            key={k.key}
            type="button"
            onClick={k.onClick}
            aria-pressed={k.active}
            className={cn(cls, 'hover:border-vca-500/50 cursor-pointer')}
          >
            {body}
          </button>
        ) : (
          <div key={k.key} className={cls}>
            {body}
          </div>
        );
      })}
    </div>
  );
}

/* ───────────── Toolbar ───────────── */

export function OpsToolbar({
  search,
  onSearch,
  placeholder,
  filters,
  resultText,
}: {
  search: string;
  onSearch: (v: string) => void;
  placeholder: string;
  filters?: ReactNode;
  resultText?: ReactNode;
}) {
  return (
    <div className="border-line flex flex-wrap items-center gap-2 border-b px-4 py-3 dark:border-white/10">
      <ListSearch value={search} onChange={onSearch} placeholder={placeholder} className="sm:w-[320px]" />
      {filters}
      {resultText && (
        <span className="ml-auto text-[12.5px] text-[#7a8196]" aria-live="polite">
          {resultText}
        </span>
      )}
    </div>
  );
}

/** Removable chips for active filters. */
export function FilterChips({ chips, onReset }: { chips: { label: string; onRemove: () => void }[]; onReset: () => void }) {
  if (chips.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-2 px-4 pt-3">
      {chips.map((c) => (
        <span
          key={c.label}
          className="bg-vca-50 text-vca-900 inline-flex items-center gap-1 rounded-full py-1 pr-1 pl-2.5 text-[12px] font-medium dark:bg-white/10 dark:text-white"
        >
          {c.label}
          <button
            type="button"
            onClick={c.onRemove}
            aria-label={`Bỏ lọc ${c.label}`}
            className="grid h-5 w-5 cursor-pointer place-items-center rounded-full hover:bg-black/10"
          >
            <X className="h-3 w-3" />
          </button>
        </span>
      ))}
      <button
        type="button"
        onClick={onReset}
        className="cursor-pointer text-[12px] text-[#6b7287] underline-offset-2 hover:underline"
      >
        Xóa bộ lọc
      </button>
    </div>
  );
}

/* ───────────── Table pieces ───────────── */

export const th = 'px-3 py-2.5 text-left text-[11.5px] font-semibold tracking-wide whitespace-nowrap text-[#7a8196] uppercase';
export const td = 'px-3 py-3 align-middle';

export function SkeletonRows({ cols, rows = 6 }: { cols: number; rows?: number }) {
  return (
    <>
      {Array.from({ length: rows }).map((_, i) => (
        <tr key={i} className="border-line border-t dark:border-white/5" aria-hidden="true">
          {Array.from({ length: cols }).map((__, j) => (
            <td key={j} className={td}>
              <div
                className="h-4 animate-pulse rounded bg-gray-100 dark:bg-white/10"
                style={{ width: `${40 + ((i * 7 + j * 13) % 50)}%` }}
              />
            </td>
          ))}
        </tr>
      ))}
    </>
  );
}

export function NoRows({ cols, children }: { cols: number; children: ReactNode }) {
  return (
    <tr>
      <td colSpan={cols} className="px-4 py-12">
        {children}
      </td>
    </tr>
  );
}

/** Detail sheet field. */
export function Field({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return (
    <div className={className}>
      <dt className="text-[11.5px] font-medium text-[#7a8196]">{label}</dt>
      <dd className="text-text-main mt-0.5 text-[13.5px] break-words dark:text-white">
        {children || <span className="text-[#9aa1b3]">—</span>}
      </dd>
    </div>
  );
}

export function SheetSection({ title, children, actions }: { title: string; children: ReactNode; actions?: ReactNode }) {
  return (
    <section className="border-line rounded-2xl border p-4 dark:border-white/10">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h3 className="text-text-main text-[13px] font-bold dark:text-white">{title}</h3>
        {actions}
      </div>
      {children}
    </section>
  );
}

/* ───────────── Error boundary ───────────── */

export function OpsRouteError({ title }: { title: string }) {
  const error = useRouteError();
  const revalidator = useRevalidator();
  const detail = isRouteErrorResponse(error) ? `${error.status} ${error.statusText}` : (error as any)?.message;
  return (
    <div className="flex flex-col items-center rounded-2xl border border-red-200 bg-red-50/50 px-6 py-14 text-center dark:border-red-500/20 dark:bg-red-500/5">
      <AlertTriangle className="mb-3 h-8 w-8 text-red-500" />
      <p className="text-text-main text-[15px] font-semibold dark:text-white">Không tải được trang {title}</p>
      <p className="mt-1 max-w-md text-[13px] text-[#7a8196]">
        Có thể do mất kết nối hoặc máy chủ đang bận. Dữ liệu của bạn không bị mất.
      </p>
      {detail && <p className="mt-2 font-mono text-[11px] text-[#9aa1b3]">{String(detail).slice(0, 160)}</p>}
      <button
        type="button"
        onClick={() => (revalidator.state === 'idle' ? window.location.reload() : undefined)}
        className="bg-vca-900 hover:bg-vca-800 mt-4 inline-flex cursor-pointer items-center gap-2 rounded-xl px-4 py-2 text-[13px] font-semibold text-white"
      >
        <RefreshCw className="h-4 w-4" /> Tải lại trang
      </button>
    </div>
  );
}

/* ───────────── Customer picker ───────────── */

export type CustomerOption = {
  id: string;
  name: string;
  email: string;
  phone: string;
  walletBalance: number;
  address?: string | null;
};

/** Searchable customer combobox backed by /admin/deliveries/lookup. */
export function CustomerPicker({
  value,
  onChange,
  invalid,
  id,
}: {
  value: CustomerOption | null;
  onChange: (c: CustomerOption | null) => void;
  invalid?: boolean;
  id?: string;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const dq = useDebounced(q, 300);
  const fetcher = useFetcher<{ customers: CustomerOption[] }>();
  useEffect(() => {
    if (open) fetcher.load(`/admin/deliveries/lookup?type=customers&q=${encodeURIComponent(dq.trim())}`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dq, open]);
  const list = fetcher.data?.customers ?? [];
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          id={id}
          type="button"
          aria-invalid={invalid || undefined}
          className={cn(
            'border-line focus-visible:border-vca-500/50 focus-visible:ring-vca-500/10 flex min-h-10 w-full cursor-pointer items-center gap-2 rounded-xl border bg-white px-3 py-1.5 text-left text-[13.5px] outline-none focus-visible:ring-4 dark:bg-white/[0.03]',
            invalid && 'border-red-400',
          )}
        >
          <UserRound className="h-4 w-4 shrink-0 text-[#8a91a5]" />
          {value ? (
            <span className="min-w-0 flex-1">
              <span className="block truncate font-semibold">{value.name}</span>
              <span className="block truncate text-[11.5px] text-[#7a8196]">
                {value.email} · {value.phone} · Ví {formatVnd(value.walletBalance)}
              </span>
            </span>
          ) : (
            <span className="flex-1 text-[#9aa1b3]">Tìm theo tên, email hoặc SĐT…</span>
          )}
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[var(--radix-popover-trigger-width)] min-w-[300px] rounded-2xl p-2">
        <label className="relative flex items-center">
          <Search className="pointer-events-none absolute left-2.5 h-4 w-4 text-[#8a91a5]" />
          <input
            autoFocus
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Gõ tên, email hoặc SĐT"
            className="border-line focus:border-vca-500/50 h-9 w-full rounded-lg border bg-white pr-2 pl-8 text-[13px] outline-none dark:bg-white/[0.03]"
          />
        </label>
        <div className="mt-2 max-h-64 overflow-y-auto" role="listbox" aria-label="Khách hàng">
          {fetcher.state !== 'idle' && list.length === 0 ? (
            <div className="flex items-center gap-2 px-2 py-3 text-[12.5px] text-[#7a8196]">
              <Loader2 className="h-4 w-4 animate-spin" /> Đang tìm…
            </div>
          ) : list.length === 0 ? (
            <div className="px-2 py-3 text-[12.5px] text-[#7a8196]">
              {dq ? `Không có khách nào khớp "${dq}"` : 'Chưa có khách hàng'}
            </div>
          ) : (
            list.map((c) => (
              <button
                key={c.id}
                type="button"
                role="option"
                aria-selected={value?.id === c.id}
                onClick={() => {
                  onChange(c);
                  setOpen(false);
                }}
                className="hover:bg-vca-50 flex w-full cursor-pointer items-center gap-2 rounded-lg px-2 py-2 text-left dark:hover:bg-white/5"
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-semibold">{c.name}</span>
                  <span className="block truncate text-[11.5px] text-[#7a8196]">
                    {c.email} · {c.phone}
                  </span>
                </span>
                <span className="text-[11.5px] text-[#7a8196] tabular-nums">{formatVnd(c.walletBalance)}</span>
                {value?.id === c.id && <Check className="text-vca-700 h-4 w-4" />}
              </button>
            ))
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}

/** Small consistent input classes for forms in sheets. */
export const inputCls =
  'h-10 w-full rounded-xl border border-line bg-white px-3 text-[13.5px] text-text-main outline-none placeholder:text-[#9aa1b3] focus:border-vca-500/50 focus:ring-4 focus:ring-vca-500/10 aria-[invalid=true]:border-red-400 dark:bg-white/[0.03]';
export const selectCls = cn(inputCls, 'cursor-pointer');
export const textareaCls =
  'w-full resize-y rounded-xl border border-line bg-white px-3 py-2.5 text-[13.5px] text-text-main outline-none placeholder:text-[#9aa1b3] focus:border-vca-500/50 focus:ring-4 focus:ring-vca-500/10 aria-[invalid=true]:border-red-400 dark:bg-white/[0.03]';
