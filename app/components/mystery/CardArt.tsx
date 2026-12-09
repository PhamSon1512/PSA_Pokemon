import type { ReactNode } from 'react';
import { RARITY_META } from '~/lib/mystery';
import { cn } from '~/lib/utils';

/** Card face, or a VCA card back when the admin hasn't uploaded art yet. */
export function CardArt({
  name,
  rarity,
  imageUrl,
  className,
  eager,
  small,
}: {
  name: string;
  rarity: string;
  imageUrl: string | null;
  className?: string;
  eager?: boolean;
  /** Thumbnail use (rails, lists): loads the light variant when the CDN offers one. */
  small?: boolean;
}) {
  if (imageUrl) {
    // pokemontcg.io serves `{n}.png` (~245px wide) next to `{n}_hires.png` (~730px): thumbnails don't need hires.
    const src = small ? imageUrl.replace(/_hires\.png$/, '.png') : imageUrl;
    return (
      <div className={cn('bg-vca-900 relative overflow-hidden rounded-[9px]', className)}>
        <img
          src={src}
          alt={name}
          className="h-full w-full object-cover"
          loading={eager ? 'eager' : 'lazy'}
          decoding="async"
          draggable={false}
        />
      </div>
    );
  }
  return (
    <div
      className={cn(
        'bg-vca-900 relative flex flex-col items-center justify-center overflow-hidden rounded-[9px] text-center',
        'bg-[repeating-linear-gradient(45deg,rgba(226,196,131,0.07)_0_2px,transparent_2px_9px)]',
        className,
      )}
    >
      <div className="border-gold-300/40 absolute inset-[6px] rounded-[6px] border" />
      <span className="font-display text-gold-300 text-[22px] font-semibold tracking-[0.12em]">VCA</span>
      <span className="text-gold-200/70 mt-1 text-[8px] tracking-[0.3em] uppercase">{RARITY_META[rarity]?.label ?? rarity}</span>
      <span className="absolute inset-x-3 bottom-3 line-clamp-2 text-[10px] leading-tight font-semibold text-white/90">{name}</span>
    </div>
  );
}

/** Gold foil slab frame around a card face. */
export function FoilFrame({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn('rounded-[12px] bg-[linear-gradient(140deg,#e2c483,#fff3cf_40%,#b98f44_75%,#eedcb0)] p-[5px]', className)}>
      {children}
    </div>
  );
}

export function RarityBadge({ rarity, className }: { rarity: string; className?: string }) {
  const meta = RARITY_META[rarity];
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap',
        className,
      )}
      style={{ background: `${meta?.color ?? '#98a2b3'}1f`, color: meta?.color ?? '#5f6a80' }}
    >
      <i className="h-1.5 w-1.5 rounded-full" style={{ background: meta?.color }} />
      {meta?.label ?? rarity}
    </span>
  );
}

/** "1 in N" phrasing for a percentage — easier to feel than 0.31%. */
export function oneIn(ratePct: number) {
  if (!ratePct || ratePct <= 0) return null;
  const n = 100 / ratePct;
  if (n < 1.5) return null;
  return n >= 10 ? Math.round(n / 5) * 5 : Math.round(n);
}
