import type { ReactNode } from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useBlocker, useSearchParams } from 'react-router';
import { AlertCircle, Eye, Loader2, RotateCcw, Save } from 'lucide-react';
import { Button } from '~/components/ui/button';
import { ConfirmDialog } from '~/components/ui/confirm-dialog';
import { cn } from '~/lib/utils';

/**
 * Building blocks for the admin settings-style pages (Nội dung website, Cài đặt chung, Thanh toán VietQR,
 * Cấu hình hệ thống): tabs that live in the URL with dirty/error markers, error summary, field errors that
 * appear on blur / on submit, a "leave without saving?" guard, live preview frame and a sticky save bar.
 */

/* ───────────── Tab in the URL (?tab=) ───────────── */

export function useUrlTab<T extends string>(tabs: readonly T[], fallback: T, param = 'tab'): [T, (t: T) => void] {
  const [params, setParams] = useSearchParams();
  const raw = params.get(param) as T | null;
  const tab = raw && tabs.includes(raw) ? raw : fallback;
  const setTab = useCallback(
    (t: T) => {
      setParams(
        (p) => {
          const next = new URLSearchParams(p);
          if (t === fallback) next.delete(param);
          else next.set(param, t);
          return next;
        },
        { replace: true, preventScrollReset: true },
      );
    },
    [setParams, fallback, param],
  );
  return [tab, setTab];
}

/* ───────────── Leave guard (only real page changes, tab switches stay free) ───────────── */

export function useLeaveGuard(dirty: boolean) {
  const blocker = useBlocker(({ currentLocation, nextLocation }) => dirty && currentLocation.pathname !== nextLocation.pathname);
  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [dirty]);
  return (
    <ConfirmDialog
      open={blocker.state === 'blocked'}
      onOpenChange={(open) => {
        if (!open && blocker.state === 'blocked') blocker.reset();
      }}
      title="Rời trang khi chưa lưu?"
      description="Những thay đổi bạn vừa nhập sẽ bị mất nếu rời trang bây giờ."
      confirmLabel="Bỏ thay đổi và rời trang"
      cancelLabel="Ở lại sửa tiếp"
      onConfirm={() => {
        if (blocker.state === 'blocked') blocker.proceed();
      }}
    />
  );
}

/* ───────────── Field errors: shown on blur and on submit, cleared while typing ───────────── */

/**
 * `all` = current validation result (recomputed from the values each render).
 * An error becomes visible when its field is left (blur) or on submit; while typing it only updates or
 * disappears, it never pops up.
 */
export function useShownErrors(all: Record<string, string | undefined>) {
  const [shown, setShown] = useState<Record<string, string>>({});
  const allKey = JSON.stringify(all);
  useEffect(() => {
    setShown((s) => {
      let changed = false;
      const next: Record<string, string> = {};
      for (const k of Object.keys(s)) {
        if (all[k]) next[k] = all[k]!;
        if (all[k] !== s[k]) changed = true;
      }
      return changed ? next : s;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allKey]);
  const blur = useCallback(
    (key: string) =>
      setShown((s) => {
        const v = all[key];
        if (!v && !(key in s)) return s;
        const next = { ...s };
        if (v) next[key] = v;
        else delete next[key];
        return next;
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [allKey],
  );
  /** Show every current error (submit). Returns true when the form is valid. */
  const showAll = useCallback(() => {
    const next = Object.fromEntries(Object.entries(all).filter(([, v]) => !!v)) as Record<string, string>;
    setShown(next);
    return Object.keys(next).length === 0;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allKey]);
  /** Server errors (or reset with {}). */
  const replace = useCallback((errs: Record<string, string>) => setShown(errs), []);
  return { shown, blur, showAll, replace };
}

/* ───────────── Tabs with markers ───────────── */

export type TabDef<T extends string> = { value: T; label: string; icon?: ReactNode; dirty?: boolean; errors?: number };

export function MarkedTabs<T extends string>({
  tabs,
  value,
  onChange,
  label,
  idPrefix,
}: {
  tabs: TabDef<T>[];
  value: T;
  onChange: (t: T) => void;
  label: string;
  idPrefix: string;
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const onKey = (e: React.KeyboardEvent, i: number) => {
    let j = -1;
    if (e.key === 'ArrowRight') j = (i + 1) % tabs.length;
    else if (e.key === 'ArrowLeft') j = (i - 1 + tabs.length) % tabs.length;
    else if (e.key === 'Home') j = 0;
    else if (e.key === 'End') j = tabs.length - 1;
    if (j < 0) return;
    e.preventDefault();
    onChange(tabs[j].value);
    refs.current[j]?.focus();
  };
  return (
    <div className="-mx-1 overflow-x-auto px-1 pb-1 [scrollbar-width:thin]">
      <div
        role="tablist"
        aria-label={label}
        className="border-line inline-flex min-w-max gap-1 rounded-xl border bg-[#f4f6fa] p-1 dark:border-white/10 dark:bg-white/[0.04]"
      >
        {tabs.map((t, i) => {
          const active = t.value === value;
          return (
            <button
              key={t.value}
              ref={(el) => {
                refs.current[i] = el;
              }}
              type="button"
              role="tab"
              id={`${idPrefix}-tab-${t.value}`}
              aria-selected={active}
              aria-controls={`${idPrefix}-panel-${t.value}`}
              tabIndex={active ? 0 : -1}
              onClick={() => onChange(t.value)}
              onKeyDown={(e) => onKey(e, i)}
              className={cn(
                'focus-visible:ring-vca-500 relative inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg px-3.5 text-[13px] font-semibold whitespace-nowrap transition outline-none focus-visible:ring-2',
                active
                  ? 'text-vca-900 bg-white shadow-xs dark:bg-white/15 dark:text-white'
                  : 'hover:text-text-main text-[#5f6a80] hover:bg-white/60 dark:text-gray-400 dark:hover:bg-white/5',
              )}
            >
              {t.icon}
              {t.label}
              {!!t.errors && (
                <span className="grid h-[18px] min-w-[18px] place-items-center rounded-full bg-red-500 px-1 text-[10.5px] font-bold text-white">
                  {t.errors}
                  <span className="sr-only"> lỗi cần sửa</span>
                </span>
              )}
              {!t.errors && t.dirty && (
                <span className="h-2 w-2 rounded-full bg-amber-500" title="Có thay đổi chưa lưu">
                  <span className="sr-only">(có thay đổi chưa lưu)</span>
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function TabPanel<T extends string>({
  value,
  current,
  idPrefix,
  children,
}: {
  value: T;
  current: T;
  idPrefix: string;
  children: ReactNode;
}) {
  if (value !== current) return null;
  return (
    <div
      role="tabpanel"
      id={`${idPrefix}-panel-${value}`}
      aria-labelledby={`${idPrefix}-tab-${value}`}
      tabIndex={-1}
      className="outline-none"
    >
      {children}
    </div>
  );
}

/* ───────────── Error summary ───────────── */

export type SummaryItem = { key: string; label: string; message: string; onJump: () => void };

export function ErrorSummary({ items, id = 'error-summary' }: { items: SummaryItem[]; id?: string }) {
  if (!items.length) return null;
  return (
    <div
      id={id}
      role="alert"
      tabIndex={-1}
      className="rounded-2xl border border-red-200 bg-red-50 p-4 text-[13px] text-red-800 outline-none dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-200"
    >
      <p className="flex items-center gap-2 font-semibold">
        <AlertCircle className="h-4 w-4" /> Còn {items.length} ô cần sửa trước khi lưu
      </p>
      <ul className="mt-2 list-disc space-y-1 pl-6">
        {items.slice(0, 8).map((it) => (
          <li key={it.key}>
            <button
              type="button"
              onClick={it.onJump}
              className="cursor-pointer text-left underline underline-offset-2 hover:no-underline"
            >
              {it.label}
            </button>
            : {it.message}
          </li>
        ))}
        {items.length > 8 && <li>… và {items.length - 8} ô khác</li>}
      </ul>
    </div>
  );
}

/** Focus a field by id after the tab holding it has rendered. */
export function focusField(id: string) {
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      const el = document.getElementById(id);
      el?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      (el as HTMLElement | null)?.focus({ preventScroll: true });
    }),
  );
}

/* ───────────── Preview frame ───────────── */

export function PreviewFrame({
  title = 'Xem trước',
  hint,
  url,
  children,
  className,
}: {
  title?: string;
  hint?: string;
  url?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      aria-label={title}
      className={cn('border-line rounded-2xl border bg-white shadow-xs dark:border-white/10 dark:bg-[#171c22]', className)}
    >
      <header className="border-line flex items-center justify-between gap-2 border-b px-4 py-3 dark:border-white/10">
        <span className="text-text-main flex items-center gap-2 text-[13px] font-bold">
          <Eye className="text-vca-600 dark:text-gold-300 h-4 w-4" /> {title}
        </span>
        <span className="text-[11.5px] text-[#7a8196]">{hint ?? 'Cập nhật ngay khi bạn gõ'}</span>
      </header>
      <div className="p-4">
        {url !== undefined ? (
          <div className="border-line overflow-hidden rounded-xl border dark:border-white/10">
            <div className="border-line flex items-center gap-2 border-b bg-[#f4f6fa] px-3 py-1.5 dark:border-white/10 dark:bg-white/[0.04]">
              <span className="flex gap-1">
                <span className="h-2 w-2 rounded-full bg-[#ff5f57]" />
                <span className="h-2 w-2 rounded-full bg-[#febc2e]" />
                <span className="h-2 w-2 rounded-full bg-[#28c840]" />
              </span>
              <span className="truncate rounded-md bg-white px-2 py-0.5 text-[10.5px] text-[#7a8196] dark:bg-white/10">{url}</span>
            </div>
            {children}
          </div>
        ) : (
          children
        )}
      </div>
    </section>
  );
}

/* ───────────── Sticky save bar ───────────── */

export function SaveBar({
  dirty,
  saving,
  onSave,
  onDiscard,
  saveLabel = 'Lưu thay đổi',
  savedHint,
}: {
  dirty: boolean;
  saving: boolean;
  onSave: () => void;
  onDiscard: () => void;
  saveLabel?: string;
  savedHint?: string;
}) {
  return (
    <div className="border-line sticky bottom-0 z-20 -mx-6 mt-2 border-t bg-white/95 px-6 py-3 backdrop-blur dark:border-white/10 dark:bg-[#11161c]/95">
      <div className="flex flex-wrap items-center justify-end gap-3">
        <span className="mr-auto text-[12.5px] text-[#7a8196]" aria-live="polite">
          {saving ? 'Đang lưu…' : dirty ? 'Có thay đổi chưa lưu' : (savedHint ?? 'Mọi thay đổi đã được lưu')}
        </span>
        <Button
          type="button"
          variant="outline"
          onClick={onDiscard}
          disabled={!dirty || saving}
          className="rounded-xl"
          title={dirty ? undefined : 'Chưa có thay đổi nào để hoàn tác'}
        >
          <RotateCcw className="mr-1.5 h-4 w-4" /> Hoàn tác thay đổi
        </Button>
        <Button type="button" onClick={onSave} disabled={saving} className="rounded-xl font-semibold">
          {saving ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Save className="mr-1.5 h-4 w-4" />}
          {saving ? 'Đang lưu…' : saveLabel}
        </Button>
      </div>
    </div>
  );
}

/** Count errors whose key belongs to a tab. */
export function useTabErrorCounts<T extends string>(shown: Record<string, string>, tabOf: (key: string) => T | undefined) {
  return useMemo(() => {
    const out: Partial<Record<T, number>> = {};
    for (const k of Object.keys(shown)) {
      const t = tabOf(k);
      if (t) out[t] = (out[t] ?? 0) + 1;
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown]);
}
