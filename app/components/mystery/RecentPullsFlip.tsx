import { useEffect, useState } from 'react';
import { cn } from '~/lib/utils';
import { CardArt, RarityBadge } from './CardArt';

export interface RecentPull {
  cardName: string;
  cardRarity: string;
  cardImageUrl: string | null;
  who: string;
  createdAt: string | number | Date;
}

/** Feed only speaks in minutes: anything older than 15 minutes is simply "gần đây". */
function ago(at: RecentPull['createdAt'], now: number) {
  const t = typeof at === 'number' ? (at < 1e12 ? at * 1000 : at) : new Date(at).getTime();
  const m = Math.floor(Math.max(0, now - t) / 60000);
  if (m < 1) return 'vừa xong';
  if (m <= 15) return `${m} phút trước`;
  return 'gần đây';
}

// How many pulls are on screen at once, by the width of the strip (container query).
const SLOT_CLASS = ['flex', 'hidden @[520px]:flex', 'hidden @[800px]:flex'];

function PullSlot({
  r,
  now,
  className,
  delay,
  divided,
}: {
  r: RecentPull;
  now: number | null;
  className?: string;
  delay: number;
  divided?: boolean;
}) {
  return (
    <div className={cn('relative h-[46px] min-w-0 flex-1 [perspective:600px]', className)}>
      <div
        className={cn('vca-flip-up absolute inset-y-0 right-0 flex items-center gap-3', divided ? 'left-4' : 'left-0')}
        style={{ animationDelay: `${delay}ms`, animationFillMode: 'both' }}
      >
        <CardArt
          name={r.cardName}
          rarity={r.cardRarity}
          imageUrl={r.cardImageUrl}
          small
          className="ring-gold-300/50 h-[46px] w-[33px] shrink-0 rounded-[4px] ring-1"
        />
        <div className="min-w-0">
          <p className="truncate text-[13px] text-white/90">
            <b className="font-semibold text-white">{r.who}</b> vừa trúng{' '}
            <b className="text-gold-200 font-semibold">{r.cardName}</b>
          </p>
          <div className="mt-1 flex items-center gap-2">
            <RarityBadge rarity={r.cardRarity} className="bg-white/10 px-1.5 text-[10.5px]" />
            {now != null && <span className="text-[11px] whitespace-nowrap text-white/45">{ago(r.createdAt, now)}</span>}
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * Live feed of recent pulls: up to three side by side (as the strip's width allows),
 * all advancing together with a small stagger. Static for reduced motion.
 */
export function RecentPullsFlip({ items }: { items: RecentPull[] }) {
  const [i, setI] = useState(0);
  const [now, setNow] = useState<number | null>(null);

  useEffect(() => {
    setNow(Date.now());
    if (items.length < 2) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const id = window.setInterval(() => {
      setI((v) => (v + 1) % items.length);
      setNow(Date.now());
    }, 3800);
    return () => window.clearInterval(id);
  }, [items.length]);

  if (!items.length) return null;
  const slots = SLOT_CLASS.slice(0, Math.min(SLOT_CLASS.length, items.length));

  return (
    <div
      className="@container relative flex items-center gap-4 rounded-2xl border border-white/10 bg-white/[0.05] py-2.5 pr-4 pl-3"
      aria-live="polite"
      aria-atomic="true"
    >
      <span className="text-gold-300 flex shrink-0 items-center gap-2 border-r border-white/10 pr-4 text-[10.5px] font-semibold tracking-[0.2em] uppercase">
        <span className="relative flex h-2 w-2">
          <span className="bg-ruby-400 absolute inline-flex h-full w-full animate-ping rounded-full opacity-70" />
          <span className="bg-ruby-500 relative inline-flex h-2 w-2 rounded-full" />
        </span>
        Vừa mở
      </span>

      <div className="flex min-w-0 flex-1 items-center gap-4">
        {slots.map((cls, k) => (
          <PullSlot
            key={`${k}-${i}`}
            r={items[(i + k) % items.length]}
            now={now}
            delay={k * 120}
            divided={k > 0}
            className={cn(cls, k > 0 && 'border-l border-white/10')}
          />
        ))}
      </div>
    </div>
  );
}
