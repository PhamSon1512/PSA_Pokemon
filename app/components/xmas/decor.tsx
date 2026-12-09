/**
 * Hand-drawn Christmas ornaments (pure SVG, no external assets).
 * Every piece is decorative: aria-hidden and pointer-events-none, so it never
 * steals a click or confuses a screen reader.
 */
import { useMemo } from 'react';
import { cn } from '~/lib/utils';

/** Dec 1 → Jan 6 (local time). */
export function isChristmasSeason(d = new Date()) {
  const m = d.getMonth();
  return m === 11 || (m === 0 && d.getDate() <= 6);
}

const deco = 'pointer-events-none select-none';

/* ── deterministic pseudo-random so SSR and client render the same needles ── */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

const BAUBLES = [
  { fill: '#c81e2c', shine: '#ff8a93' },
  { fill: '#d1aa5f', shine: '#fff1c9' },
  { fill: '#17397d', shine: '#8ba8dd' },
  { fill: '#c81e2c', shine: '#ff8a93' },
  { fill: '#d1aa5f', shine: '#fff1c9' },
];

/**
 * Pine garland that drapes across the full width, with hanging baubles.
 * Built as one 240px tile of needles repeated through an SVG <pattern>.
 */
export function Garland({ className }: { className?: string }) {
  const tile = useMemo(() => {
    const r = rng(7);
    const needles: { x1: number; y1: number; x2: number; y2: number; c: string; w: number }[] = [];
    // the rope sags between x=0 and x=240 (y from 6 → 14 → 6)
    // Round everything: server and browser Math.sin/cos can differ in the last digit,
    // which would otherwise cause a hydration mismatch.
    const q = (v: number) => Math.round(v * 100) / 100;
    const ropeY = (x: number) => q(6 + Math.sin((x / 240) * Math.PI) * 8);
    const greens = ['#1d4a2f', '#24583a', '#2f6b45', '#173d27', '#3a7a50'];
    for (let i = 0; i < 260; i++) {
      const x = r() * 240;
      const y = ropeY(x) + (r() - 0.5) * 6;
      const a = r() * Math.PI * 2;
      const len = 4 + r() * 6;
      needles.push({
        x1: q(x),
        y1: q(y),
        x2: q(x + Math.cos(a) * len),
        y2: q(y + Math.sin(a) * len * 0.75),
        c: greens[Math.floor(r() * greens.length)],
        w: q(0.9 + r() * 0.8),
      });
    }
    return { needles, ropeY };
  }, []);

  return (
    <div aria-hidden className={cn(deco, 'relative h-[42px] w-full overflow-hidden', className)}>
      <svg className="absolute inset-0 h-full w-full" preserveAspectRatio="none">
        <defs>
          <pattern id="vca-garland" width="240" height="42" patternUnits="userSpaceOnUse">
            {tile.needles.map((n, i) => (
              <line key={i} x1={n.x1} y1={n.y1} x2={n.x2} y2={n.y2} stroke={n.c} strokeWidth={n.w} strokeLinecap="round" />
            ))}
            {/* tiny berries tucked in the pine */}
            {[30, 92, 150, 205].map((x, i) => (
              <g key={x}>
                <circle cx={x} cy={tile.ropeY(x) + 1} r="1.9" fill="#b8192a" />
                <circle cx={x + 3} cy={tile.ropeY(x) + 2.5} r="1.6" fill={i % 2 ? '#d42735' : '#961424'} />
              </g>
            ))}
            {/* hanging baubles at the low point of each sag */}
            {[60, 180].map((x, i) => {
              const b = BAUBLES[i % BAUBLES.length];
              const top = tile.ropeY(x) + 3;
              const len = i % 2 ? 13 : 8;
              return (
                <g key={x}>
                  <line x1={x} y1={top} x2={x} y2={top + len} stroke="#b98f44" strokeWidth="0.8" />
                  <rect x={x - 2} y={top + len - 1} width="4" height="3" rx="0.8" fill="#d1aa5f" />
                  <circle cx={x} cy={top + len + 6} r="5.6" fill={b.fill} />
                  <circle cx={x - 1.8} cy={top + len + 4} r="1.6" fill={b.shine} opacity="0.85" />
                </g>
              );
            })}
          </pattern>
        </defs>
        <rect width="100%" height="42" fill="url(#vca-garland)" />
      </svg>
    </div>
  );
}

export function SantaHat({ className }: { className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 64 52" className={cn(deco, className)}>
      <path d="M8 38 C14 18 30 4 48 8 C56 10 60 18 58 26 C52 20 44 20 40 26 L44 38 Z" fill="#c81e2c" />
      <path d="M40 26 C44 20 52 20 58 26 C56 22 50 17 44 18 Z" fill="#961424" opacity="0.6" />
      <rect x="4" y="34" width="44" height="12" rx="6" fill="#fbf8f2" />
      <rect x="4" y="34" width="44" height="4" rx="2" fill="#ffffff" />
      <circle cx="58" cy="28" r="6" fill="#fbf8f2" />
      <circle cx="56.5" cy="26.5" r="2" fill="#ffffff" />
    </svg>
  );
}

export function ChristmasTree({ className, lights = true }: { className?: string; lights?: boolean }) {
  return (
    <svg aria-hidden viewBox="0 0 120 170" className={cn(deco, className)}>
      <rect x="52" y="146" width="16" height="18" rx="2" fill="#5a3a22" />
      <path d="M60 10 L96 64 H78 L106 104 H84 L114 146 H6 L36 104 H14 L42 64 H24 Z" fill="#1f5236" />
      <path d="M60 10 L96 64 H78 L106 104 H84 L114 146 H60 Z" fill="#173f2a" opacity="0.55" />
      {/* tinsel */}
      <path d="M34 70 Q60 84 86 66" stroke="#d1aa5f" strokeWidth="2" fill="none" strokeLinecap="round" />
      <path d="M24 110 Q60 128 98 106" stroke="#d1aa5f" strokeWidth="2" fill="none" strokeLinecap="round" />
      {lights && (
        <g>
          {[
            [46, 56, '#c81e2c'],
            [72, 52, '#fff1c9'],
            [52, 92, '#8ba8dd'],
            [82, 90, '#c81e2c'],
            [36, 132, '#fff1c9'],
            [66, 128, '#c81e2c'],
            [94, 134, '#8ba8dd'],
            [60, 76, '#d1aa5f'],
          ].map(([x, y, c], i) => (
            <circle
              key={i}
              cx={x as number}
              cy={y as number}
              r="3.6"
              fill={c as string}
              className="vca-twinkle"
              style={{ animationDelay: `${i * 0.37}s` }}
            />
          ))}
        </g>
      )}
      <path d="M60 0 L63.5 7.5 L71.5 8.2 L65.4 13.4 L67.3 21.3 L60 17 L52.7 21.3 L54.6 13.4 L48.5 8.2 L56.5 7.5 Z" fill="#e2c483" />
    </svg>
  );
}

export function GiftBox({ className, box = '#17397d', ribbon = '#d1aa5f' }: { className?: string; box?: string; ribbon?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 80 80" className={cn(deco, className)}>
      <rect x="8" y="32" width="64" height="44" rx="3" fill={box} />
      <rect x="8" y="32" width="64" height="44" rx="3" fill="#000" opacity="0.08" />
      <rect x="4" y="24" width="72" height="13" rx="3" fill={box} />
      <rect x="34" y="24" width="12" height="52" fill={ribbon} />
      <rect x="4" y="27" width="72" height="5" fill="#fff" opacity="0.12" />
      <path d="M40 24 C30 8 14 12 20 22 C23 26 32 25 40 24 Z" fill={ribbon} />
      <path d="M40 24 C50 8 66 12 60 22 C57 26 48 25 40 24 Z" fill={ribbon} />
      <circle cx="40" cy="23" r="4.5" fill={ribbon} />
      <circle cx="38.6" cy="21.8" r="1.4" fill="#fff" opacity="0.6" />
    </svg>
  );
}

export function Stocking({ className, color = '#c81e2c' }: { className?: string; color?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 60 92" className={cn(deco, className)}>
      <path d="M14 18 H44 V58 C44 66 50 70 54 74 C60 80 54 90 44 88 L18 84 C8 82 4 72 10 64 C14 58 14 54 14 48 Z" fill={color} />
      <path d="M14 30 H44 V36 H14 Z" fill="#fff" opacity="0.12" />
      <path
        d="M36 74 C40 80 48 84 54 80"
        stroke="#fff"
        strokeWidth="2.4"
        strokeDasharray="1 4.5"
        strokeLinecap="round"
        fill="none"
        opacity="0.7"
      />
      <rect x="10" y="6" width="38" height="16" rx="5" fill="#fbf8f2" />
      <rect x="10" y="6" width="38" height="5" rx="2.5" fill="#ffffff" />
      <path d="M44 8 C52 0 58 6 52 12" stroke="#b98f44" strokeWidth="1.6" fill="none" />
    </svg>
  );
}

export function CandyCane({ className }: { className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 48 100" className={cn(deco, className)}>
      <defs>
        <clipPath id="vca-cane">
          <path d="M18 96 V32 C18 14 42 12 42 30 V36 H34 V30 C34 22 26 22 26 32 V96 Z" />
        </clipPath>
      </defs>
      <path d="M18 96 V32 C18 14 42 12 42 30 V36 H34 V30 C34 22 26 22 26 32 V96 Z" fill="#fbf8f2" />
      <g clipPath="url(#vca-cane)">
        {Array.from({ length: 12 }).map((_, i) => (
          <rect key={i} x="-10" y={i * 10} width="70" height="4.5" fill="#c81e2c" transform={`rotate(-32 24 ${i * 10})`} />
        ))}
      </g>
      <path d="M20 94 V34" stroke="#fff" strokeWidth="1.4" opacity="0.6" />
    </svg>
  );
}

/** Thin bauble on a string, used to hang from the top edge of dark sections. */
export function HangingBauble({
  className,
  length = 40,
  color = '#c81e2c',
}: {
  className?: string;
  length?: number;
  color?: string;
}) {
  return (
    <svg
      aria-hidden
      viewBox={`0 0 30 ${length + 30}`}
      className={cn(deco, 'vca-sway', className)}
      style={{ width: 30, height: length + 30 }}
    >
      <line x1="15" y1="0" x2="15" y2={length} stroke="#d1aa5f" strokeWidth="1" />
      <rect x="11.5" y={length - 1} width="7" height="5" rx="1.2" fill="#d1aa5f" />
      <circle cx="15" cy={length + 15} r="11" fill={color} />
      <path
        d={`M5 ${length + 13} Q15 ${length + 18} 25 ${length + 13}`}
        stroke="#fff"
        strokeOpacity="0.35"
        strokeWidth="1.4"
        fill="none"
      />
      <circle cx="11" cy={length + 10} r="3" fill="#fff" opacity="0.45" />
    </svg>
  );
}

/** Soft snow drift for the bottom edge of a dark section. */
export function SnowDrift({ className, fill = '#f6f4ef' }: { className?: string; fill?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 1440 60" preserveAspectRatio="none" className={cn(deco, 'block h-[46px] w-full', className)}>
      <path
        d="M0 34 C120 14 210 40 330 30 C450 20 520 4 660 18 C800 32 880 42 1010 26 C1130 12 1240 20 1330 32 C1380 38 1410 30 1440 26 V60 H0 Z"
        fill={fill}
      />
      <path d="M0 40 C160 28 260 48 420 40 C600 30 700 46 900 40 C1080 34 1240 48 1440 38 V60 H0 Z" fill={fill} opacity="0.7" />
    </svg>
  );
}
