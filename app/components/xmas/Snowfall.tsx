import { useEffect, useRef } from 'react';

/**
 * Canvas snowfall that never covers controls.
 *
 * - pointer-events: none, so it can't swallow a click.
 * - Interactive elements are measured when the page settles (after scroll/resize,
 *   and every couple of seconds while idle); a flake inside one of those boxes is
 *   simply not drawn, so it looks like it drifts behind the button / input.
 * - Flakes are blitted from one pre-rendered sprite (no per-flake shadowBlur,
 *   which is what made the old version expensive).
 * - Off for prefers-reduced-motion, paused while the tab is hidden.
 */
const AVOID =
  'a,button,input,select,textarea,label,summary,[role="button"],[role="tab"],[role="checkbox"],[role="radio"],[role="combobox"],[role="switch"],[role="menuitem"],[contenteditable="true"],[data-snow-avoid]';

interface Flake {
  x: number;
  y: number;
  r: number;
  vy: number;
  vx: number;
  phase: number;
  alpha: number;
}

export function Snowfall({ enabled }: { enabled: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!enabled) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    let w = 0;
    let h = 0;
    let dpr = 1;
    let flakes: Flake[] = [];
    let boxes: DOMRect[] = [];
    let raf = 0;
    let last = performance.now();

    // One soft glowing flake, drawn once and scaled per flake.
    const SPRITE = 32;
    const sprite = document.createElement('canvas');
    sprite.width = sprite.height = SPRITE;
    const sctx = sprite.getContext('2d')!;
    const g = sctx.createRadialGradient(SPRITE / 2, SPRITE / 2, 0, SPRITE / 2, SPRITE / 2, SPRITE / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.35, 'rgba(255,255,255,0.95)');
    g.addColorStop(0.6, 'rgba(200,220,250,0.35)');
    g.addColorStop(1, 'rgba(160,190,240,0)');
    sctx.fillStyle = g;
    sctx.fillRect(0, 0, SPRITE, SPRITE);

    const spawn = (y?: number): Flake => {
      const r = 0.8 + Math.random() * 2.4;
      return {
        x: Math.random() * w,
        y: y ?? Math.random() * h,
        r,
        vy: 14 + r * 11 + Math.random() * 10,
        vx: -6 + Math.random() * 12,
        phase: Math.random() * Math.PI * 2,
        alpha: 0.45 + Math.random() * 0.5,
      };
    };

    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      w = window.innerWidth;
      h = window.innerHeight;
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const target = Math.min(80, Math.round(w / 18));
      if (flakes.length < target) flakes = flakes.concat(Array.from({ length: target - flakes.length }, () => spawn()));
      else flakes.length = target;
      measure();
    };

    const measure = () => {
      const next: DOMRect[] = [];
      document.querySelectorAll<HTMLElement>(AVOID).forEach((el) => {
        const b = el.getBoundingClientRect();
        if (b.width === 0 || b.height === 0) return;
        if (b.bottom < 0 || b.top > h || b.right < 0 || b.left > w) return;
        next.push(b);
      });
      boxes = next;
    };

    const hidden = (x: number, y: number, pad: number) => {
      for (const b of boxes) {
        if (x > b.left - pad && x < b.right + pad && y > b.top - pad && y < b.bottom + pad) return true;
      }
      return false;
    };

    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      ctx.clearRect(0, 0, w, h);
      for (const f of flakes) {
        f.phase += dt * 1.3;
        f.y += f.vy * dt;
        f.x += (f.vx + Math.sin(f.phase) * 12) * dt;
        if (f.y > h + 6) Object.assign(f, spawn(-6));
        if (f.x < -6) f.x = w + 6;
        else if (f.x > w + 6) f.x = -6;
        if (hidden(f.x, f.y, 6 + f.r)) continue;
        const d = f.r * 4;
        ctx.globalAlpha = f.alpha;
        ctx.drawImage(sprite, f.x - d / 2, f.y - d / 2, d, d);
      }
      ctx.globalAlpha = 1;
      raf = requestAnimationFrame(tick);
    };

    // Re-measure only when things have settled: 150 ms after the last scroll, and every 2 s while idle.
    const IDLE_MS = 2000;
    let measureTimer = window.setInterval(measure, IDLE_MS);
    let scrollTimer = 0;
    const onScroll = () => {
      window.clearTimeout(scrollTimer);
      scrollTimer = window.setTimeout(measure, 150);
    };
    const onVisibility = () => {
      if (document.hidden) {
        cancelAnimationFrame(raf);
        window.clearInterval(measureTimer);
      } else {
        last = performance.now();
        measure();
        measureTimer = window.setInterval(measure, IDLE_MS);
        raf = requestAnimationFrame(tick);
      }
    };

    resize();
    raf = requestAnimationFrame(tick);
    window.addEventListener('resize', resize);
    window.addEventListener('scroll', onScroll, { passive: true });
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      cancelAnimationFrame(raf);
      window.clearInterval(measureTimer);
      window.clearTimeout(scrollTimer);
      window.removeEventListener('resize', resize);
      window.removeEventListener('scroll', onScroll);
      document.removeEventListener('visibilitychange', onVisibility);
      ctx.clearRect(0, 0, w, h);
    };
  }, [enabled]);

  if (!enabled) return null;
  return <canvas ref={ref} aria-hidden className="pointer-events-none fixed inset-0 z-[45]" />;
}
