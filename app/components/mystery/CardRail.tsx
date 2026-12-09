import type { ReactNode } from 'react';
import { useEffect, useRef } from 'react';
import { cn } from '~/lib/utils';

/**
 * Infinite card strip the visitor can grab.
 *
 * - Auto-scrolls; slows to a stop while the mouse hovers it.
 * - Drag with the mouse or swipe with a finger to scrub forward/backward;
 *   letting go fast flings it, then it eases back to the auto speed.
 * - Horizontal wheel / trackpad (or Shift + wheel) scrubs too; vertical wheel
 *   is left alone so the page still scrolls.
 * - A drag never counts as a click, so opening a card is deliberate.
 * - The list is rendered twice for the loop; the copy is hidden from AT and tab order.
 */
export interface CardRailHandle {
  nudge: (dir: 1 | -1) => void;
}

export function CardRail<T>({
  items,
  getKey,
  renderItem,
  onSelect,
  direction = 1,
  speed = 26,
  className,
  handleRef,
  label,
}: {
  items: T[];
  getKey: (item: T) => string;
  renderItem: (item: T) => ReactNode;
  onSelect: (item: T) => void;
  direction?: 1 | -1;
  speed?: number;
  className?: string;
  handleRef?: { current: CardRailHandle | null };
  label: string;
}) {
  const viewport = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const state = useRef({ x: 0, v: -direction * speed, hover: false, dragging: false, moved: false, lastX: 0, lastT: 0, width: 0 });

  useEffect(() => {
    const vp = viewport.current;
    const tr = track.current;
    if (!vp || !tr) return;
    const s = state.current;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const auto = () => (reduced || s.hover ? 0 : -direction * speed);

    const measure = () => {
      s.width = tr.scrollWidth / 2;
    };
    const wrap = () => {
      if (!s.width) return;
      while (s.x <= -s.width) s.x += s.width;
      while (s.x > 0) s.x -= s.width;
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(tr);

    let raf = 0;
    let last = performance.now();
    let lastX = NaN;
    let visible = true;
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (!s.dragging) {
        // ease the current velocity toward the auto speed (≈ 1.2 s half-life after a fling)
        s.v += (auto() - s.v) * Math.min(1, dt * 1.8);
        if (Math.abs(s.v) < 0.5 && auto() === 0) s.v = 0;
        s.x += s.v * dt;
      }
      wrap();
      // Skip the style write when nothing moved (hovered + settled) to avoid needless compositing.
      const rx = Math.round(s.x * 10) / 10;
      if (rx !== lastX) {
        tr.style.transform = `translate3d(${rx}px,0,0)`;
        lastX = rx;
      }
      raf = requestAnimationFrame(tick);
    };
    const start = () => {
      if (raf || !visible || document.hidden) return;
      last = performance.now();
      raf = requestAnimationFrame(tick);
    };
    const stop = () => {
      cancelAnimationFrame(raf);
      raf = 0;
    };
    // Only animate while the rail is on screen and the tab is visible.
    const io = new IntersectionObserver(([entry]) => {
      visible = !!entry?.isIntersecting;
      if (visible) start();
      else stop();
    });
    io.observe(vp);
    const onVisibility = () => (document.hidden ? stop() : start());
    document.addEventListener('visibilitychange', onVisibility);
    start();

    const onMove = (e: PointerEvent) => {
      if (!s.dragging) return;
      const now = performance.now();
      const dx = e.clientX - s.lastX;
      const dt = Math.max(1, now - s.lastT) / 1000;
      s.x += dx;
      s.v = s.v * 0.6 + (dx / dt) * 0.4;
      if (Math.abs(dx) > 0) s.moved = s.moved || Math.abs(e.clientX - startX) > 6;
      s.lastX = e.clientX;
      s.lastT = now;
    };
    let startX = 0;
    const onUp = () => {
      s.dragging = false;
      vp.classList.remove('cursor-grabbing');
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      // cap the fling so a wild flick doesn't blur the cards
      s.v = Math.max(-2600, Math.min(2600, s.v));
    };
    const onDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      s.dragging = true;
      s.moved = false;
      s.lastX = startX = e.clientX;
      s.lastT = performance.now();
      s.v = 0;
      vp.classList.add('cursor-grabbing');
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
    };
    // A click right after a drag is swallowed before it reaches a card.
    const onClickCapture = (e: MouseEvent) => {
      if (s.moved) {
        e.stopPropagation();
        e.preventDefault();
        s.moved = false;
      }
    };
    const onWheel = (e: WheelEvent) => {
      const dx = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.shiftKey ? e.deltaY : 0;
      if (!dx) return;
      e.preventDefault();
      s.x -= dx;
      s.v = -dx * 8;
    };
    const onEnter = (e: PointerEvent) => {
      if (e.pointerType === 'mouse') s.hover = true;
    };
    const onLeave = () => {
      s.hover = false;
    };

    vp.addEventListener('pointerdown', onDown);
    vp.addEventListener('click', onClickCapture, true);
    vp.addEventListener('wheel', onWheel, { passive: false });
    vp.addEventListener('pointerenter', onEnter);
    vp.addEventListener('pointerleave', onLeave);
    if (handleRef) {
      handleRef.current = {
        nudge: (dir) => {
          s.v = -dir * 1400;
        },
      };
    }
    return () => {
      stop();
      io.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
      ro.disconnect();
      onUp();
      vp.removeEventListener('pointerdown', onDown);
      vp.removeEventListener('click', onClickCapture, true);
      vp.removeEventListener('wheel', onWheel);
      vp.removeEventListener('pointerenter', onEnter);
      vp.removeEventListener('pointerleave', onLeave);
      if (handleRef) handleRef.current = null;
    };
  }, [direction, speed, handleRef, items.length]);

  const list = items.length ? items : [];
  return (
    <div
      ref={viewport}
      role="region"
      aria-label={label}
      className={cn('relative cursor-grab touch-pan-y overflow-hidden select-none', className)}
      data-snow-avoid
    >
      <div ref={track} className="flex w-max gap-4 px-2 will-change-transform">
        {[0, 1].map((copy) =>
          list.map((item) => (
            <button
              key={`${copy}-${getKey(item)}`}
              type="button"
              tabIndex={copy ? -1 : 0}
              aria-hidden={copy ? true : undefined}
              onClick={() => onSelect(item)}
              className="focus-visible:ring-gold-300 focus-visible:ring-offset-vca-950 shrink-0 cursor-pointer rounded-[14px] text-left outline-none focus-visible:ring-2 focus-visible:ring-offset-2"
            >
              {renderItem(item)}
            </button>
          )),
        )}
      </div>
    </div>
  );
}
