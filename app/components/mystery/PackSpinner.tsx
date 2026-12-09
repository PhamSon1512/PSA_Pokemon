import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Sparkles } from 'lucide-react';
import { Button } from '~/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '~/components/ui/dialog';
import { RARITIES, RARITY_META } from '~/lib/mystery';
import { cn } from '~/lib/utils';
import { CardArt } from './CardArt';

export interface SpinCard {
  name: string;
  rarity: string;
  imageUrl: string | null;
  ratePct?: number;
}

export interface SpinResult extends SpinCard {
  pullId: string;
  rateBps: number;
}

const CARD_W = 132;
const GAP = 14;
const STEP = CARD_W + GAP;
const REEL_LEN = 64;
const CARD_BACK = '/card-back.webp';

/** Rarity ranking from the pool itself: the rarer the odds, the higher the rank. */
const RARITY_RANK: Record<string, number> = { COMMON: 0, UNCOMMON: 1, RARE: 2, EPIC: 3, LEGENDARY: 4, SECRET: 5 };

function pickWeighted(pool: SpinCard[]): SpinCard {
  const total = pool.reduce((s, c) => s + Math.max(c.ratePct ?? 1, 0.01), 0);
  let r = Math.random() * total;
  for (const c of pool) {
    r -= Math.max(c.ratePct ?? 1, 0.01);
    if (r <= 0) return c;
  }
  return pool[pool.length - 1];
}

type ReelItem = SpinCard & { key: string; super?: boolean; winner?: boolean };

/** Builds one reel: weighted filler, the real result at `winAt`, and one "super" card somewhere in view. */
function buildReel(pool: SpinCard[], result: SpinResult, winAt: number): ReelItem[] {
  const base = pool.length ? pool : [result];
  const items: ReelItem[] = Array.from({ length: REEL_LEN }, (_, i) => ({ ...pickWeighted(base), key: `f${i}` }));
  const top = base
    .slice()
    .sort((a, b) => (RARITY_RANK[b.rarity] ?? 0) - (RARITY_RANK[a.rarity] ?? 0) || (a.ratePct ?? 99) - (b.ratePct ?? 99))[0];
  let superAt = winAt - 7 + Math.floor(Math.random() * 12);
  if (superAt === winAt) superAt = winAt - 3;
  items[superAt] = { ...top, key: `s${superAt}`, super: true };
  items[winAt] = {
    ...result,
    key: `w${winAt}`,
    winner: true,
    super: (RARITY_RANK[result.rarity] ?? 0) >= (RARITY_RANK[top.rarity] ?? 0),
  };
  return items;
}

const easeOut = (t: number) => 1 - Math.pow(1 - t, 4.2);

interface PackSpinnerProps {
  results: SpinResult[] | null;
  pool: SpinCard[];
  /** Called when every reel has stopped (or the user skips): show the summary. */
  onDone: () => void;
}

export function PackSpinner({ results, pool, onDone }: PackSpinnerProps) {
  const open = Boolean(results?.length);
  const [round, setRound] = useState(0);
  const [phase, setPhase] = useState<'spinning' | 'stopped'>('spinning');
  // The dialog mounts its content in a portal after `open` flips: start only once the reel exists.
  const [viewportEl, setViewportEl] = useState<HTMLDivElement | null>(null);
  const track = useRef<HTMLDivElement>(null);
  const cells = useRef<(HTMLDivElement | null)[]>([]);
  const raf = useRef(0);

  useEffect(() => {
    if (open) setRound(0);
  }, [open, results]);

  const total = results?.length ?? 0;
  const result = results?.[round];
  const winAt = useMemo(() => 50 + Math.floor(Math.random() * 6), [round, results]); // eslint-disable-line react-hooks/exhaustive-deps
  const reel = useMemo(() => (result ? buildReel(pool, result, winAt) : []), [result, pool, winAt]);

  useEffect(() => {
    if (!open || !result || !track.current || !viewportEl) return;
    setPhase('spinning');
    const vw = viewportEl.clientWidth;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const duration = reduced ? 500 : total > 1 ? 4200 : 6400;
    // Land somewhere inside the winning card, not dead centre every time.
    const jitter = (Math.random() - 0.5) * CARD_W * 0.6;
    const endX = -(winAt * STEP + CARD_W / 2 - vw / 2 + jitter);
    const startX = 0;
    let active = -1;
    let t0 = 0;

    const setActive = (i: number) => {
      if (i === active) return;
      cells.current[active]?.removeAttribute('data-active');
      cells.current[i]?.setAttribute('data-active', '');
      active = i;
    };

    const frame = (now: number) => {
      if (!t0) t0 = now;
      const t = Math.min(1, (now - t0) / duration);
      const x = startX + (endX - startX) * easeOut(t);
      track.current!.style.transform = `translate3d(${x}px,0,0)`;
      setActive(Math.floor((vw / 2 - x) / STEP));
      if (t < 1) raf.current = requestAnimationFrame(frame);
      else {
        setActive(winAt);
        // Settle back to the centre of the card, then reveal.
        track.current!.style.transition = 'transform 380ms cubic-bezier(.3,1.3,.5,1)';
        track.current!.style.transform = `translate3d(${-(winAt * STEP + CARD_W / 2 - vw / 2)}px,0,0)`;
        window.setTimeout(() => setPhase('stopped'), 400);
      }
    };
    track.current.style.transition = 'none';
    track.current.style.transform = `translate3d(${startX}px,0,0)`;
    raf.current = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf.current);
      cells.current[active]?.removeAttribute('data-active');
    };
  }, [open, result, winAt, total, viewportEl]);

  const next = useCallback(() => {
    if (round + 1 < total) setRound((r) => r + 1);
    else onDone();
  }, [round, total, onDone]);

  // Multi-pack: keep the rhythm going once a card is revealed.
  useEffect(() => {
    if (phase !== 'stopped' || round + 1 >= total) return;
    const id = window.setTimeout(next, 1700);
    return () => window.clearTimeout(id);
  }, [phase, round, total, next]);

  const meta = result ? RARITY_META[result.rarity] : undefined;

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onDone()}>
      <DialogContent
        className="border-gold-300/20 max-w-[calc(100%-1rem)] gap-0 overflow-hidden bg-[radial-gradient(ellipse_at_50%_0%,#1d3f86_0%,#0b1a3a_55%,#060f24_100%)] p-0 text-white sm:max-w-[1040px] dark:bg-[radial-gradient(ellipse_at_50%_0%,#1d3f86_0%,#0b1a3a_55%,#060f24_100%)] [&>button]:text-white/70"
        onInteractOutside={(e) => e.preventDefault()}
      >
        <div className="flex items-end justify-between gap-4 px-6 pt-6">
          <div>
            <p className="text-gold-300 text-[11px] font-semibold tracking-[0.26em] uppercase">
              {total > 1 ? `Lượt ${round + 1} / ${total}` : 'Đang mở túi'}
            </p>
            <DialogTitle className="font-display mt-1 text-[24px] font-medium text-white">
              {phase === 'stopped' && result ? result.name : 'Vòng quay đang chạy…'}
            </DialogTitle>
            <DialogDescription className="mt-0.5 text-[12.5px] text-white/55">
              {phase === 'stopped' && meta ? `${meta.label} · đã lưu vào bộ sưu tập` : 'Thẻ dừng ở vạch vàng là thẻ của bạn'}
            </DialogDescription>
          </div>
          <Button
            type="button"
            variant="ghost"
            onClick={onDone}
            className="h-9 rounded-lg px-3 text-[12.5px] text-white/70 hover:bg-white/10 hover:text-white"
          >
            Bỏ qua hiệu ứng
          </Button>
        </div>

        <div
          ref={setViewportEl}
          className="relative mt-5 h-[262px] overflow-hidden [mask-image:linear-gradient(90deg,transparent,#000_12%,#000_88%,transparent)]"
        >
          {/* centre marker */}
          <div
            aria-hidden
            className={cn(
              'pointer-events-none absolute inset-y-0 left-1/2 z-20 w-[3px] -translate-x-1/2 transition-opacity duration-500',
              phase === 'stopped' && 'opacity-0',
            )}
          >
            <span className="from-gold-300 via-gold-200 to-gold-300 absolute inset-0 bg-gradient-to-b shadow-[0_0_14px_rgba(226,196,131,0.9)]" />
            <span className="border-t-gold-300 absolute -top-px left-1/2 -translate-x-1/2 border-x-[9px] border-t-[11px] border-x-transparent" />
            <span className="border-b-gold-300 absolute -bottom-px left-1/2 -translate-x-1/2 border-x-[9px] border-b-[11px] border-x-transparent" />
          </div>

          <div ref={track} className="absolute top-1/2 left-0 flex -translate-y-1/2 will-change-transform" style={{ gap: GAP }}>
            {reel.map((c, i) => {
              const color = RARITY_META[c.rarity]?.color ?? '#98a2b3';
              const revealed = phase === 'stopped' && c.winner;
              return (
                <div
                  key={`${round}-${c.key}`}
                  ref={(el) => {
                    cells.current[i] = el;
                  }}
                  className={cn(
                    'vca-reel-cell relative shrink-0 [perspective:900px]',
                    phase === 'stopped' && !c.winner && 'opacity-35 saturate-50',
                  )}
                  style={{ width: CARD_W, height: CARD_W * 1.4, ['--rc' as string]: color }}
                >
                  <div
                    className={cn(
                      'relative h-full w-full transition-transform duration-700 [transform-style:preserve-3d]',
                      revealed && '[transform:rotateY(180deg)]',
                    )}
                  >
                    {/* back */}
                    <div
                      className={cn(
                        'absolute inset-0 overflow-hidden rounded-[10px] [backface-visibility:hidden]',
                        c.super ? 'vca-reel-super' : 'vca-reel-frame',
                      )}
                    >
                      <img src={CARD_BACK} alt="" draggable={false} className="h-full w-full rounded-[7px] object-cover" />
                      {c.super && (
                        <span className="bg-gold-300 text-vca-950 absolute top-1.5 right-1.5 grid h-6 w-6 place-items-center rounded-full shadow">
                          <Sparkles className="h-3.5 w-3.5" />
                        </span>
                      )}
                    </div>
                    {/* front, only for the winning card */}
                    {c.winner && (
                      <div
                        className={cn(
                          'absolute inset-0 [transform:rotateY(180deg)] overflow-hidden rounded-[10px] [backface-visibility:hidden]',
                          c.super ? 'vca-reel-super' : 'vca-reel-frame',
                        )}
                      >
                        <CardArt
                          name={c.name}
                          rarity={c.rarity}
                          imageUrl={c.imageUrl}
                          className="h-full w-full rounded-[7px]"
                          eager
                        />
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 px-6 pt-3 pb-6">
          <ul className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-white/55" aria-label="Màu khung theo độ hiếm">
            {RARITIES.map((k) => [k, RARITY_META[k]] as const).map(([k, m]) => (
              <li key={k} className="flex items-center gap-1.5">
                <i className="h-2.5 w-2.5 rounded-[3px]" style={{ background: m.color }} />
                {m.label}
              </li>
            ))}
          </ul>
          {phase === 'stopped' && (
            <Button
              type="button"
              onClick={next}
              className="bg-gold-300 text-vca-950 hover:bg-gold-200 h-10 rounded-xl px-5 font-semibold"
            >
              {round + 1 < total ? 'Quay lá tiếp' : total > 1 ? 'Xem tất cả thẻ' : 'Xem thẻ của bạn'}
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
