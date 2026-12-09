import type { ReactNode } from 'react';
import type { DateRange } from 'react-day-picker';
import { useEffect, useMemo, useRef, useState } from 'react';
import { format } from 'date-fns';
import { vi } from 'date-fns/locale';
import { CalendarDays, ClipboardPaste, ImagePlus, Loader2, MoreHorizontal, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import { uploadImageToMedia } from '~/components/admin/SingleImageUpload';
import { Calendar } from '~/components/ui/calendar';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '~/components/ui/dropdown-menu';
import { ListPager, normalizeText } from '~/components/ui/list-controls';
import { Popover, PopoverContent, PopoverTrigger } from '~/components/ui/popover';
import { cn } from '~/lib/utils';

/**
 * Admin kit — shared building blocks for every admin screen.
 * One look, one behaviour: row actions behind ⋯, pager with page size, required marks,
 * debounced search, date-range picker, image drop/paste zone, counted textarea.
 */

/* ───────────── Required mark & field label ───────────── */

export function RequiredMark() {
  return (
    <span className="ml-0.5 text-red-500" aria-hidden="true">
      *
    </span>
  );
}

export function FieldLabel({
  htmlFor,
  children,
  required,
  hint,
  count,
  max,
}: {
  htmlFor?: string;
  children: ReactNode;
  required?: boolean;
  hint?: ReactNode;
  count?: number;
  max?: number;
}) {
  return (
    <div className="mb-1.5 flex items-end justify-between gap-2">
      <label htmlFor={htmlFor} className="text-text-main text-[13px] font-semibold">
        {children}
        {required && <RequiredMark />}
        {required && <span className="sr-only"> (bắt buộc)</span>}
        {hint && <span className="ml-1.5 text-[12px] font-normal text-[#7a8196]">{hint}</span>}
      </label>
      {max != null && (
        <span
          className={cn('text-[11.5px] tabular-nums', (count ?? 0) > max ? 'font-semibold text-red-500' : 'text-[#9aa1b3]')}
          aria-live="polite"
        >
          {count ?? 0}/{max}
        </span>
      )}
    </div>
  );
}

export function FieldError({ children }: { children?: ReactNode }) {
  if (!children) return null;
  return (
    <p role="alert" className="mt-1 text-[12px] font-medium text-red-500">
      {children}
    </p>
  );
}

/* ───────────── Debounce ───────────── */

export function useDebounced<T>(value: T, ms = 300): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

/* ───────────── Row actions (⋯) ───────────── */

export type RowAction = {
  label: string;
  icon?: ReactNode;
  onSelect: () => void;
  destructive?: boolean;
  disabled?: boolean;
  /** Draws a separator above this item. */
  separated?: boolean;
};

/**
 * One ⋯ button per row. Hidden until the row is hovered or focused (row needs `group` class),
 * always visible while its menu is open and on touch screens.
 */
export function RowActions({ actions, label = 'Thao tác' }: { actions: RowAction[]; label?: string }) {
  const visible = actions.filter(Boolean);
  if (visible.length === 0) return null;
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={label}
          onClick={(e) => e.stopPropagation()}
          className="hover:text-text-main inline-grid h-8 w-8 cursor-pointer place-items-center rounded-lg text-[#6b7287] transition hover:bg-black/5 focus-visible:opacity-100 data-[state=open]:bg-black/5 data-[state=open]:opacity-100 md:opacity-0 md:group-focus-within:opacity-100 md:group-hover:opacity-100 dark:hover:bg-white/10"
        >
          <MoreHorizontal className="h-4 w-4" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-[180px] rounded-xl p-1" onClick={(e) => e.stopPropagation()}>
        {visible.map((a, i) => (
          <div key={a.label}>
            {a.separated && i > 0 && <DropdownMenuSeparator />}
            <DropdownMenuItem
              disabled={a.disabled}
              onSelect={() => a.onSelect()}
              className={cn(
                'cursor-pointer gap-2 rounded-lg px-2.5 py-2 text-[13px]',
                a.destructive && 'text-red-600 focus:bg-red-50 focus:text-red-700 dark:focus:bg-red-500/10',
              )}
            >
              {a.icon}
              {a.label}
            </DropdownMenuItem>
          </div>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/* ───────────── Paged list (client side) ───────────── */

export const PAGE_SIZES = [10, 20, 50, 100] as const;

/** Client-side search + paging + page size + row selection for a list already on the page. */
export function usePagedList<T extends { id: string | number }>(items: T[], fields: (item: T) => unknown[], initialPageSize = 10) {
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(initialPageSize);
  const [selected, setSelected] = useState<Set<T['id']>>(new Set());

  const filtered = useMemo(() => {
    const q = normalizeText(query.trim());
    if (!q) return items;
    return items.filter((it) => fields(it).some((f) => normalizeText(f).includes(q)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, query]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  useEffect(() => setPage(1), [query, pageSize]);
  useEffect(() => {
    if (page > pageCount) setPage(pageCount);
  }, [page, pageCount]);
  // Drop selections that no longer exist.
  useEffect(() => {
    setSelected((prev) => {
      const ids = new Set(items.map((i) => i.id));
      const next = new Set([...prev].filter((id) => ids.has(id)));
      return next.size === prev.size ? prev : next;
    });
  }, [items]);

  const offset = (page - 1) * pageSize;
  const pageItems = filtered.slice(offset, offset + pageSize);
  const allOnPage = pageItems.length > 0 && pageItems.every((i) => selected.has(i.id));
  const someOnPage = pageItems.some((i) => selected.has(i.id));

  return {
    query,
    setQuery,
    page,
    setPage,
    pageSize,
    setPageSize,
    pageCount,
    filtered,
    pageItems,
    offset,
    total: items.length,
    selected,
    isSelected: (id: T['id']) => selected.has(id),
    toggle: (id: T['id']) =>
      setSelected((prev) => {
        const next = new Set(prev);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        return next;
      }),
    toggleAllOnPage: () =>
      setSelected((prev) => {
        const next = new Set(prev);
        if (allOnPage) pageItems.forEach((i) => next.delete(i.id));
        else pageItems.forEach((i) => next.add(i.id));
        return next;
      }),
    clearSelection: () => setSelected(new Set()),
    allOnPage,
    someOnPage,
  };
}

/** "1–10 trên 42 đơn  [Hiển thị 10 ▾]   ‹ 1 2 … 5 ›" */
export function DataPager({
  page,
  pageCount,
  pageSize,
  shown,
  onPage,
  onPageSize,
  unit = 'mục',
}: {
  page: number;
  pageCount: number;
  pageSize: number;
  shown: number;
  onPage: (p: number) => void;
  onPageSize: (n: number) => void;
  unit?: string;
}) {
  if (shown === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-3 px-4 pb-3">
      <label className="flex items-center gap-2 pt-3 text-[12.5px] text-[#7a8196]">
        Hiển thị
        <select
          value={pageSize}
          onChange={(e) => onPageSize(Number(e.target.value))}
          className="border-line text-text-main focus:border-vca-500/50 h-8 cursor-pointer rounded-lg border bg-white px-2 text-[13px] font-medium outline-none dark:bg-white/[0.03]"
        >
          {PAGE_SIZES.map((n) => (
            <option key={n} value={n}>
              {n} / trang
            </option>
          ))}
        </select>
      </label>
      <div className="min-w-0 flex-1">
        <ListPager page={page} pageCount={pageCount} pageSize={pageSize} shown={shown} onPage={onPage} unit={unit} />
      </div>
    </div>
  );
}

/** Header/cell checkbox with indeterminate support. */
export function SelectBox({
  checked,
  indeterminate,
  onChange,
  label,
}: {
  checked: boolean;
  indeterminate?: boolean;
  onChange: () => void;
  label: string;
}) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = !!indeterminate && !checked;
  }, [indeterminate, checked]);
  return (
    <input
      ref={ref}
      type="checkbox"
      aria-label={label}
      checked={checked}
      onChange={onChange}
      onClick={(e) => e.stopPropagation()}
      className="border-line accent-vca-700 h-4 w-4 cursor-pointer rounded"
    />
  );
}

/** Sticky bar shown while rows are selected. */
export function BulkBar({ count, onClear, children }: { count: number; onClear: () => void; children: ReactNode }) {
  if (count === 0) return null;
  return (
    <div
      role="region"
      aria-label="Thao tác hàng loạt"
      className="border-vca-500/20 bg-vca-50 dark:bg-vca-500/10 flex flex-wrap items-center gap-2 rounded-xl border px-4 py-2.5 text-[13px]"
    >
      <span className="text-vca-900 font-semibold dark:text-white">Đã chọn {count}</span>
      <button
        type="button"
        onClick={onClear}
        className="cursor-pointer text-[12.5px] text-[#6b7287] underline-offset-2 hover:underline"
      >
        Bỏ chọn
      </button>
      <div className="ml-auto flex flex-wrap items-center gap-2">{children}</div>
    </div>
  );
}

/* ───────────── Date range ───────────── */

export type IsoRange = { from: string | null; to: string | null };

const toDate = (s: string | null) => (s ? new Date(s) : undefined);

/**
 * One field, two clicks: first click picks the start, second the end.
 * Values are ISO strings (start of day / end of day local time).
 */
export function DateRangeField({
  value,
  onChange,
  placeholder = 'Chọn khoảng ngày',
  disablePast = true,
  invalid,
  id,
}: {
  value: IsoRange;
  onChange: (v: IsoRange) => void;
  placeholder?: string;
  disablePast?: boolean;
  invalid?: boolean;
  id?: string;
}) {
  const [open, setOpen] = useState(false);
  const range: DateRange | undefined = value.from ? { from: toDate(value.from), to: toDate(value.to) } : undefined;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const fmt = (d?: Date) => (d ? format(d, 'dd/MM/yyyy', { locale: vi }) : '');
  const text = range?.from ? `${fmt(range.from)} → ${range.to ? fmt(range.to) : '…'}` : '';

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          id={id}
          type="button"
          aria-invalid={invalid || undefined}
          className={cn(
            'border-line focus-visible:border-vca-500/50 focus-visible:ring-vca-500/10 flex h-10 w-full cursor-pointer items-center gap-2 rounded-xl border bg-white px-3 text-left text-[13.5px] transition outline-none focus-visible:ring-4 dark:bg-white/[0.03]',
            invalid && 'border-red-400',
          )}
        >
          <CalendarDays className="h-4 w-4 shrink-0 text-[#8a91a5]" />
          <span className={cn('flex-1 truncate', !text && 'text-[#9aa1b3]')}>{text || placeholder}</span>
          {text && (
            <span
              role="button"
              tabIndex={0}
              aria-label="Xoá khoảng ngày"
              onClick={(e) => {
                e.stopPropagation();
                onChange({ from: null, to: null });
              }}
              className="grid h-6 w-6 place-items-center rounded-full text-[#8a91a5] hover:bg-black/5"
            >
              <X className="h-3.5 w-3.5" />
            </span>
          )}
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-auto rounded-2xl p-0">
        <Calendar
          mode="range"
          locale={vi}
          numberOfMonths={2}
          selected={range}
          defaultMonth={range?.from ?? today}
          disabled={disablePast ? { before: today } : undefined}
          onSelect={(r) => {
            const from = r?.from ? new Date(r.from) : null;
            const to = r?.to ? new Date(r.to) : null;
            from?.setHours(0, 0, 0, 0);
            to?.setHours(23, 59, 59, 999);
            onChange({ from: from ? from.toISOString() : null, to: to ? to.toISOString() : null });
            if (from && to && to.getTime() !== from.getTime() + 86399999) setOpen(false);
          }}
          classNames={{
            range_start: 'rounded-l-md bg-vca-700 text-white [&_button]:!bg-vca-700 [&_button]:!text-white',
            range_end: 'rounded-r-md bg-vca-700 text-white [&_button]:!bg-vca-700 [&_button]:!text-white',
            range_middle:
              'rounded-none bg-vca-500/15 [&_button]:!bg-transparent [&_button]:!text-vca-900 dark:[&_button]:!text-white',
          }}
        />
        <div className="border-line flex items-center justify-between border-t px-3 py-2 text-[12px] text-[#7a8196]">
          <span>{range?.from && !range.to ? 'Chọn ngày kết thúc' : 'Chọn ngày bắt đầu rồi ngày kết thúc'}</span>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="text-vca-700 hover:bg-vca-50 cursor-pointer rounded-md px-2 py-1 font-semibold"
          >
            Xong
          </button>
        </div>
      </PopoverContent>
    </Popover>
  );
}

/* ───────────── Image drop / paste ───────────── */

/**
 * Single image field: click to choose, drag & drop, or paste (Ctrl+V) while focused/hovered.
 * Uploads to /api/media and returns the public URL.
 */
export function ImageDropzone({
  value,
  onChange,
  invalid,
  aspect = 'aspect-[4/3]',
  hint = 'PNG, JPG, WEBP · tối đa 5MB',
  id,
}: {
  value: string | null | undefined;
  onChange: (url: string | null) => void;
  invalid?: boolean;
  aspect?: string;
  hint?: string;
  id?: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const zoneRef = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState(false);
  const [drag, setDrag] = useState(false);
  const [hover, setHover] = useState(false);

  const upload = async (file?: File | null) => {
    if (!file) return;
    setBusy(true);
    try {
      onChange(await uploadImageToMedia(file));
    } catch (e: any) {
      toast.error(e?.message || 'Không tải được ảnh');
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  // Paste anywhere on the page while the pointer is over the zone or it has focus.
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const active = zoneRef.current?.contains(document.activeElement);
      if (!hover && !active) return;
      const file = Array.from(e.clipboardData?.files ?? []).find((f) => f.type.startsWith('image/'));
      if (file) {
        e.preventDefault();
        void upload(file);
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hover]);

  return (
    <div
      ref={zoneRef}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      onDragOver={(e) => {
        e.preventDefault();
        setDrag(true);
      }}
      onDragLeave={() => setDrag(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDrag(false);
        void upload(Array.from(e.dataTransfer.files).find((f) => f.type.startsWith('image/')));
      }}
      className={cn(
        'group/drop relative overflow-hidden rounded-2xl border-2 border-dashed bg-[#fafbfd] transition dark:bg-white/[0.02]',
        aspect,
        drag ? 'border-vca-500 bg-vca-50' : invalid ? 'border-red-400' : 'border-line hover:border-vca-500/50',
      )}
    >
      {value ? (
        <>
          <img src={value} alt="" className="h-full w-full object-contain" />
          <div className="absolute inset-x-0 bottom-0 flex justify-end gap-1.5 bg-gradient-to-t from-black/50 to-transparent p-2 opacity-0 transition group-hover/drop:opacity-100 focus-within:opacity-100">
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              className="text-text-main cursor-pointer rounded-lg bg-white/95 px-2.5 py-1.5 text-[12px] font-semibold"
            >
              Đổi ảnh
            </button>
            <button
              type="button"
              onClick={() => onChange(null)}
              aria-label="Gỡ ảnh"
              className="grid cursor-pointer place-items-center rounded-lg bg-white/95 px-2 text-red-600"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </>
      ) : (
        <button
          id={id}
          type="button"
          onClick={() => inputRef.current?.click()}
          className="focus-visible:bg-vca-50 flex h-full w-full cursor-pointer flex-col items-center justify-center gap-2 p-4 text-center outline-none"
        >
          <span className="text-vca-700 dark:text-gold-300 grid h-11 w-11 place-items-center rounded-full bg-white shadow-xs dark:bg-white/10">
            <ImagePlus className="h-5 w-5" />
          </span>
          <span className="text-text-main text-[13px] font-semibold">Kéo thả ảnh vào đây hoặc bấm để chọn</span>
          <span className="flex items-center gap-1 text-[12px] text-[#7a8196]">
            <ClipboardPaste className="h-3.5 w-3.5" /> Hoặc dán ảnh (Ctrl+V) · {hint}
          </span>
        </button>
      )}
      {busy && (
        <div className="absolute inset-0 grid place-items-center bg-white/70 dark:bg-black/50" role="status" aria-live="polite">
          <Loader2 className="text-vca-700 h-6 w-6 animate-spin" />
          <span className="sr-only">Đang tải ảnh</span>
        </div>
      )}
      <input
        ref={inputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="hidden"
        onChange={(e) => upload(e.target.files?.[0])}
      />
    </div>
  );
}

/* ───────────── Counted textarea ───────────── */

export function CountedTextarea({
  value,
  onChange,
  max,
  rows = 4,
  id,
  placeholder,
  invalid,
}: {
  value: string;
  onChange: (v: string) => void;
  max: number;
  rows?: number;
  id?: string;
  placeholder?: string;
  invalid?: boolean;
}) {
  return (
    <div className="relative">
      <textarea
        id={id}
        rows={rows}
        value={value}
        maxLength={max}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value.slice(0, max))}
        aria-invalid={invalid || undefined}
        className={cn(
          'border-line focus:border-vca-500/50 focus:ring-vca-500/10 w-full resize-y rounded-xl border bg-white px-3 py-2.5 pb-6 text-[13.5px] outline-none focus:ring-4 dark:bg-white/[0.03]',
          invalid && 'border-red-400',
        )}
      />
      <span
        className={cn(
          'pointer-events-none absolute right-3 bottom-2 text-[11.5px] tabular-nums',
          value.length >= max ? 'font-semibold text-amber-600' : 'text-[#9aa1b3]',
        )}
      >
        {value.length}/{max}
      </span>
    </div>
  );
}

/* ───────────── Section card ───────────── */

export function Panel({
  title,
  description,
  actions,
  children,
  className,
}: {
  title?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={cn('border-line rounded-2xl border bg-white shadow-xs dark:border-white/10 dark:bg-[#171c22]', className)}>
      {(title || actions) && (
        <header className="border-line flex flex-wrap items-start justify-between gap-3 border-b px-5 py-4 dark:border-white/10">
          <div>
            {title && <h2 className="text-text-main text-[15px] font-bold">{title}</h2>}
            {description && <p className="mt-0.5 text-[12.5px] text-[#7a8196]">{description}</p>}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </header>
      )}
      <div className="p-5">{children}</div>
    </section>
  );
}

/** Turn a Vietnamese label into a machine code: "Nhân viên kho" → "nhan-vien-kho". */
export function slugifyVi(input: string, sep = '-') {
  return normalizeText(input)
    .replace(/[^a-z0-9]+/g, sep)
    .replace(new RegExp(`^\\${sep}+|\\${sep}+$`, 'g'), '')
    .slice(0, 48);
}
