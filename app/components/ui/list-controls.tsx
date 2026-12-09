import type { ReactNode } from 'react';
import { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Search, X } from 'lucide-react';
import { cn } from '~/lib/utils';

/** Lowercase, strip Vietnamese diacritics: "Đơn Giao" matches "don giao". */
export function normalizeText(v: unknown) {
  return String(v ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase();
}

/**
 * Client-side search + pagination for a list already loaded on the page.
 * `fields` returns the strings a row should be found by.
 */
export function useListControls<T>(items: T[], fields: (item: T) => unknown[], pageSize = 10) {
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);

  const filtered = useMemo(() => {
    const q = normalizeText(query.trim());
    if (!q) return items;
    return items.filter((it) => fields(it).some((f) => normalizeText(f).includes(q)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, query]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  // Searching or shrinking the list never leaves the user on an empty page.
  useEffect(() => setPage(1), [query]);
  useEffect(() => {
    if (page > pageCount) setPage(pageCount);
  }, [page, pageCount]);

  const pageItems = filtered.slice((page - 1) * pageSize, page * pageSize);
  return { query, setQuery, page, setPage, pageCount, pageSize, filtered, pageItems, total: items.length };
}

export function ListSearch({
  value,
  onChange,
  placeholder = 'Tìm kiếm…',
  className,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  className?: string;
}) {
  return (
    <label className={cn('relative flex h-10 w-full items-center sm:w-[280px]', className)}>
      <span className="sr-only">{placeholder}</span>
      <Search className="pointer-events-none absolute left-3 h-4 w-4 text-[#8a91a5]" strokeWidth={1.8} />
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        maxLength={80}
        className="border-line text-text-main focus:border-vca-500/50 focus:ring-vca-500/10 h-full w-full rounded-xl border bg-white pr-9 pl-9 text-[13.5px] transition outline-none placeholder:text-[#9aa1b3] focus:ring-4 dark:bg-white/[0.03] [&::-webkit-search-cancel-button]:hidden"
      />
      {value && (
        <button
          type="button"
          onClick={() => onChange('')}
          aria-label="Xoá từ khoá"
          className="absolute right-2 grid h-6 w-6 cursor-pointer place-items-center rounded-full text-[#8a91a5] hover:bg-black/5 dark:hover:bg-white/10"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      )}
    </label>
  );
}

function pagesToShow(page: number, count: number): (number | '…')[] {
  if (count <= 7) return Array.from({ length: count }, (_, i) => i + 1);
  const set = new Set([1, count, page - 1, page, page + 1].filter((p) => p >= 1 && p <= count));
  const sorted = [...set].sort((a, b) => a - b);
  const out: (number | '…')[] = [];
  sorted.forEach((p, i) => {
    if (i > 0 && p - (sorted[i - 1] as number) > 1) out.push('…');
    out.push(p);
  });
  return out;
}

export function ListPager({
  page,
  pageCount,
  pageSize,
  shown,
  onPage,
  unit = 'mục',
}: {
  page: number;
  pageCount: number;
  pageSize: number;
  /** Number of rows after filtering. */
  shown: number;
  onPage: (p: number) => void;
  unit?: string;
}) {
  if (shown === 0) return null;
  const from = (page - 1) * pageSize + 1;
  const to = Math.min(shown, page * pageSize);
  const btn =
    'grid h-8 min-w-8 cursor-pointer place-items-center rounded-lg px-2 text-[13px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40';
  return (
    <nav className="flex flex-wrap items-center justify-between gap-3 pt-3" aria-label="Phân trang">
      <p className="text-[12.5px] text-[#7a8196]">
        {from}–{to} trên {shown} {unit}
      </p>
      {pageCount > 1 && (
        <div className="flex items-center gap-1">
          <button
            type="button"
            className={cn(btn, 'hover:bg-black/5 dark:hover:bg-white/10')}
            disabled={page <= 1}
            onClick={() => onPage(page - 1)}
            aria-label="Trang trước"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          {pagesToShow(page, pageCount).map((p, i) =>
            p === '…' ? (
              <span key={`e${i}`} className="px-1 text-[#9aa1b3]">
                …
              </span>
            ) : (
              <button
                key={p}
                type="button"
                onClick={() => onPage(p)}
                aria-current={p === page ? 'page' : undefined}
                className={cn(
                  btn,
                  p === page
                    ? 'bg-vca-900 dark:bg-gold-400 dark:text-vca-950 text-white'
                    : 'text-text-main hover:bg-black/5 dark:hover:bg-white/10',
                )}
              >
                {p}
              </button>
            ),
          )}
          <button
            type="button"
            className={cn(btn, 'hover:bg-black/5 dark:hover:bg-white/10')}
            disabled={page >= pageCount}
            onClick={() => onPage(page + 1)}
            aria-label="Trang sau"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      )}
    </nav>
  );
}

/** Soft frame for tables: hairline border, white surface, rounded. */
export function TableShell({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn('border-line overflow-hidden rounded-2xl border bg-white dark:bg-white/[0.02]', className)}>{children}</div>
  );
}

export function EmptyBlock({ icon, title, hint, action }: { icon?: ReactNode; title: string; hint?: string; action?: ReactNode }) {
  return (
    <div className="border-line flex flex-col items-center rounded-2xl border border-dashed bg-[#fafbfd] px-6 py-12 text-center dark:bg-white/[0.02]">
      {icon && (
        <div className="bg-brand-soft text-vca-700 dark:text-gold-300 mb-3 grid h-11 w-11 place-items-center rounded-full dark:bg-white/5">
          {icon}
        </div>
      )}
      <p className="text-text-main text-[14px] font-semibold">{title}</p>
      {hint && <p className="mt-1 max-w-sm text-[13px] text-[#7a8196]">{hint}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
