import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { FileText, History, Loader2, Search, ShieldCheck, ShoppingBag, Sparkles, X } from 'lucide-react';
import { AppTooltip } from '~/components/ui/app-tooltip';
import { http } from '~/lib/http';
import { RARITY_META } from '~/lib/mystery';
import { cn } from '~/lib/utils';

interface SearchResultPayload {
  query: string;
  products: { id: string; name: string; slug: string; price: number; image: string | null }[];
  cards: { id: string; certNumber: string; cardName: string; itemGrade: string | null; image?: string | null }[];
  posts: { id: string; title: string; slug: string; excerpt: string | null; image?: string | null }[];
  mysteryCards?: { id: string; name: string; rarity: string; image: string | null; packName: string }[];
}

type FlatItem = {
  key: string;
  url: string;
  label: string;
  subLabel?: string;
  image?: string | null;
  rarity?: string;
  group: 'mystery' | 'product' | 'card' | 'post';
};

const GROUP_LABEL: Record<FlatItem['group'], string> = {
  mystery: 'Thẻ trong túi mù',
  product: 'Cửa hàng',
  card: 'Thẻ đã kiểm định',
  post: 'Bài viết',
};

/** pokemontcg.io serves a light `{n}.png` next to `{n}_hires.png`: thumbnails don't need hires. */
const thumb = (url?: string | null) => (url ? url.replace(/_hires\.png$/, '.png') : null);

const RECENT_KEY = 'cardvault_recent_searches';

/** Open the search panel from elsewhere (the mobile menu). */
export const OPEN_SEARCH_EVENT = 'vca:open-search';
export function openGlobalSearch() {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(OPEN_SEARCH_EVENT));
}

export function GlobalSearchDialog({ triggerClassName }: { triggerClassName?: string }) {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<SearchResultPayload | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [recentSearches, setRecentSearches] = useState<string[]>([]);
  // Shortcut hint: decided after mount so SSR markup stays stable.
  const [isMac, setIsMac] = useState(false);
  useEffect(() => setIsMac(/Mac|iPhone|iPad/.test(navigator.platform)), []);
  const inputRef = useRef<HTMLInputElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onOpen = () => setOpen(true);
    window.addEventListener(OPEN_SEARCH_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_SEARCH_EVENT, onOpen);
  }, []);

  useEffect(() => {
    if (!open) return;
    const t = window.setTimeout(() => inputRef.current?.focus(), 30);
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(t);
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      try {
        const raw = localStorage.getItem(RECENT_KEY);
        if (raw) setRecentSearches(JSON.parse(raw).slice(0, 5));
      } catch {
        // ignore
      }
    }
  }, [open]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    const trimmed = query.trim();
    if (!open) return;
    if (trimmed.length < 2) {
      setData(null);
      setLoading(false);
      return;
    }

    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await http.get<SearchResultPayload>(`/api/search?q=${encodeURIComponent(trimmed)}`);
        if (res.data) {
          setData(res.data);
          setActiveIndex(0);
        }
      } catch {
        setData(null);
      } finally {
        setLoading(false);
      }
    }, 300);

    return () => clearTimeout(timer);
  }, [query, open]);

  const flatItems: FlatItem[] = [];
  if (data) {
    for (const m of data.mysteryCards ?? []) {
      flatItems.push({
        key: `m-${m.id}`,
        url: `/?card=${encodeURIComponent(m.id)}`,
        label: m.name,
        subLabel: `${RARITY_META[m.rarity]?.label ?? m.rarity} · ${m.packName}`,
        image: m.image,
        rarity: m.rarity,
        group: 'mystery',
      });
    }
    for (const p of data.products) {
      flatItems.push({
        key: `p-${p.id}`,
        url: `/products/${p.slug}`,
        label: p.name,
        subLabel: `${p.price.toLocaleString('vi-VN')} ₫`,
        image: p.image,
        group: 'product',
      });
    }
    for (const c of data.cards) {
      flatItems.push({
        key: `c-${c.id}`,
        url: `/verify/${c.certNumber}`,
        label: `#${c.certNumber} — ${c.cardName}`,
        subLabel: c.itemGrade ?? undefined,
        image: c.image,
        group: 'card',
      });
    }
    for (const post of data.posts) {
      flatItems.push({
        key: `post-${post.id}`,
        url: `/blog/${post.slug}`,
        label: post.title,
        subLabel: post.excerpt ?? undefined,
        image: post.image,
        group: 'post',
      });
    }
  }

  const saveRecent = (q: string) => {
    const trimmed = q.trim();
    if (trimmed.length < 2 || typeof window === 'undefined') return;
    const next = [trimmed, ...recentSearches.filter((s) => s !== trimmed)].slice(0, 5);
    setRecentSearches(next);
    localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  };

  const handleSelect = (url: string) => {
    saveRecent(query);
    setOpen(false);
    navigate(url);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (flatItems.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % flatItems.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) => (prev - 1 + flatItems.length) % flatItems.length);
    } else if (e.key === 'Enter' && flatItems[activeIndex]) {
      e.preventDefault();
      handleSelect(flatItems[activeIndex].url);
    }
  };

  const showResults = query.trim().length >= 2 || recentSearches.length > 0;

  return (
    <div ref={rootRef} className="relative">
      <AppTooltip content={`Tìm kiếm · ${isMac ? '⌘K' : 'Ctrl K'}`} side="bottom">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-label="Tìm kiếm sản phẩm, mã chứng nhận, bài viết"
          aria-expanded={open}
          aria-controls="vca-search-panel"
          className={cn(
            'text-vca-800 focus-visible:ring-vca-500/40 dark:text-gold-200 grid h-9 w-9 cursor-pointer place-items-center rounded-full transition-colors focus-visible:ring-2 focus-visible:outline-none',
            open ? 'bg-gold-100 ring-gold-400/60 dark:bg-gold-400/15 ring-1' : 'hover:bg-vca-50 dark:hover:bg-white/10',
            triggerClassName,
          )}
        >
          {open ? (
            <X className="h-[17px] w-[17px]" strokeWidth={1.9} />
          ) : (
            <Search className="h-[17px] w-[17px]" strokeWidth={1.9} />
          )}
        </button>
      </AppTooltip>

      {open && (
        <div
          id="vca-search-panel"
          role="search"
          // Phones: a full-width panel under the header; larger screens: anchored to the button.
          className="animate-in fade-in-0 slide-in-from-top-2 fixed inset-x-3 top-[86px] z-[60] duration-200 sm:absolute sm:inset-x-auto sm:top-[calc(100%+22px)] sm:-right-12 sm:w-[min(480px,calc(100vw-2rem))]"
        >
          <div className="border-gold-400/70 dark:border-gold-400/40 flex h-[54px] items-center gap-3 rounded-2xl border bg-[#fffdf8] px-4 shadow-[0_0_0_4px_rgba(226,196,131,0.16),0_20px_44px_-16px_rgba(13,33,73,0.4)] dark:bg-[#121a2c]">
            <Search className="text-gold-700 dark:text-gold-300 h-[18px] w-[18px] shrink-0" strokeWidth={1.8} />
            <input
              ref={inputRef}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={handleKeyDown}
              maxLength={80}
              placeholder="Tìm thẻ, túi mù, mã chứng nhận…"
              aria-label="Từ khoá tìm kiếm"
              className="text-vca-950 h-full min-w-0 flex-1 bg-transparent text-[15px] outline-none placeholder:text-[#a08d6b] dark:text-white dark:placeholder:text-white/40"
            />
            {loading ? (
              <Loader2 className="text-gold-700 h-4 w-4 shrink-0 animate-spin" />
            ) : query ? (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="Xoá từ khoá"
                className="hover:bg-gold-100 grid h-7 w-7 cursor-pointer place-items-center rounded-full text-[#8b7a5a] dark:hover:bg-white/10"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            ) : (
              <kbd className="border-gold-300/60 hidden rounded-md border px-1.5 py-0.5 text-[10px] font-semibold text-[#8b7a5a] lg:inline">
                Esc
              </kbd>
            )}
          </div>

          {showResults && (
            <div className="border-vca-900/[0.08] mt-2 max-h-[min(60vh,440px)] overflow-y-auto rounded-2xl border bg-white p-2 shadow-[0_20px_44px_-16px_rgba(13,33,73,0.35)] dark:border-white/10 dark:bg-[#121a2c]">
              {query.trim().length < 2 ? (
                <div>
                  <div className="px-3 pt-1 pb-1.5 text-[10.5px] font-semibold tracking-[0.18em] text-[#8b8f9c] uppercase">
                    Tìm gần đây
                  </div>
                  {recentSearches.map((item) => (
                    <button
                      key={item}
                      type="button"
                      onClick={() => setQuery(item)}
                      className="text-vca-950 hover:bg-vca-50 flex w-full cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm dark:text-gray-200 dark:hover:bg-white/5"
                    >
                      <History className="h-3.5 w-3.5 text-[#8b8f9c]" />
                      <span className="truncate">{item}</span>
                    </button>
                  ))}
                </div>
              ) : !loading && flatItems.length === 0 ? (
                <div className="px-3 py-6 text-center text-sm text-[#6b7286] dark:text-gray-400">
                  Không có kết quả cho &ldquo;{query.trim()}&rdquo;. Thử tên thẻ khác hoặc mã chứng nhận.
                </div>
              ) : (
                <ul role="listbox" aria-label="Kết quả tìm kiếm">
                  {flatItems.map((item, idx) => {
                    const isActive = idx === activeIndex;
                    const Icon =
                      item.group === 'product'
                        ? ShoppingBag
                        : item.group === 'card'
                          ? ShieldCheck
                          : item.group === 'mystery'
                            ? Sparkles
                            : FileText;
                    const isCard = item.group === 'mystery' || item.group === 'card';
                    const img = thumb(item.image);
                    const heading = idx === 0 || flatItems[idx - 1].group !== item.group;
                    return (
                      <li key={item.key} role="option" aria-selected={isActive}>
                        {heading && (
                          <div
                            className={cn(
                              'px-3 pb-1 text-[10.5px] font-semibold tracking-[0.16em] text-[#8b8f9c] uppercase',
                              idx === 0 ? 'pt-1' : 'pt-3',
                            )}
                          >
                            {GROUP_LABEL[item.group]}
                          </div>
                        )}
                        <button
                          type="button"
                          onMouseEnter={() => setActiveIndex(idx)}
                          onClick={() => handleSelect(item.url)}
                          className={cn(
                            'flex w-full cursor-pointer items-center gap-3 rounded-xl px-2.5 py-2 text-left transition-colors',
                            isActive ? 'bg-vca-50 dark:bg-white/[0.07]' : '',
                          )}
                        >
                          <span
                            className={cn(
                              'bg-gold-100 text-gold-700 dark:bg-gold-400/15 dark:text-gold-200 relative grid shrink-0 place-items-center overflow-hidden',
                              isCard ? 'h-[50px] w-9 rounded-[5px]' : 'h-11 w-11 rounded-lg',
                            )}
                            style={
                              item.rarity
                                ? { boxShadow: `0 0 0 1.5px ${RARITY_META[item.rarity]?.color ?? 'transparent'}` }
                                : undefined
                            }
                          >
                            {img ? (
                              <img src={img} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover" />
                            ) : (
                              <Icon className="h-4 w-4" strokeWidth={1.8} />
                            )}
                          </span>
                          <span className="min-w-0">
                            <span className="text-vca-950 block truncate text-[13.5px] font-semibold dark:text-white">
                              {item.label}
                            </span>
                            {item.subLabel && (
                              <span className="block truncate text-xs text-[#6b7286] dark:text-gray-400">{item.subLabel}</span>
                            )}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
