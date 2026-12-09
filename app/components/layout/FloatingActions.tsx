import type { SiteSettings } from '~/.server/services/settings.service';
import type { SocialKey } from '~/lib/general-settings';
import { useEffect, useState } from 'react';
import { ArrowUp, MessageCircle, Phone, Snowflake, X } from 'lucide-react';
import { AppTooltip } from '~/components/ui/app-tooltip';
import { filledSocials } from '~/lib/general-settings';
import { cn } from '~/lib/utils';

interface FloatingActionsProps {
  settings?: SiteSettings;
  /** Shown only during the Christmas season. */
  snow?: { on: boolean; toggle: () => void };
}

/**
 * Zalo mark as in the official logo: a white speech bubble whose left rim and
 * tail show as a thick blue crescent, with the blue "Zalo" wordmark inside.
 */
export function ZaloIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 100 100" className={className} aria-hidden>
      {/* blue bubble behind, the white bubble sits up-right of it leaving the crescent */}
      <path
        fill="#0068FF"
        d="M48 5C23.7 5 5 23.6 5 47c0 13.4 6.1 25.2 15.8 33L17 95.5 34.6 87c4.3 1.3 8.8 2 13.4 2 24.3 0 43-18.6 43-42S72.3 5 48 5Z"
      />
      <path
        fill="#fff"
        d="M53 4C30.4 4 13 21.4 13 43.5c0 12.4 5.5 23.3 14.3 30.5L25 86.5l13.6-7c4.5 1.6 9.4 2.5 14.4 2.5 22.6 0 43-16.4 43-38.5S75.6 4 53 4Z"
      />
      <text
        x="56"
        y="54"
        textAnchor="middle"
        fontFamily="'Be Vietnam Pro','Helvetica Neue',Arial,sans-serif"
        fontWeight="700"
        fontSize="27"
        letterSpacing="-0.6"
        fill="#0068FF"
      >
        Zalo
      </text>
    </svg>
  );
}

/** Messenger mark (2020+): the bubble in the blue → purple → pink → orange gradient, white bolt. */
export function MessengerIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="-0.6 -0.6 25.2 25.8" className={className} aria-hidden>
      <defs>
        <radialGradient id="vca-msgr" cx="19.25%" cy="99.47%" r="108.96%" fx="19.25%" fy="99.47%">
          <stop offset="0" stopColor="#0099FF" />
          <stop offset="0.61" stopColor="#A033FF" />
          <stop offset="0.93" stopColor="#FF5280" />
          <stop offset="1" stopColor="#FF7061" />
        </radialGradient>
      </defs>
      <path
        fill="url(#vca-msgr)"
        d="M.001 11.639C.001 4.949 5.241 0 12.001 0S24 4.95 24 11.639c0 6.689-5.24 11.638-12 11.638-1.21 0-2.38-.16-3.47-.46a.96.96 0 0 0-.64.05l-2.39 1.05a.96.96 0 0 1-1.35-.85l-.07-2.14a.97.97 0 0 0-.32-.68A11.39 11.389 0 0 1 .002 11.64z"
      />
      <path
        fill="#fff"
        d="M4.795 15.049l3.526-5.6a1.8 1.8 0 0 1 2.608-.48l2.805 2.104c.26.195.616.194.876-.002l3.788-2.874c.505-.383 1.165.222.826.758l-3.526 5.6a1.8 1.8 0 0 1-2.608.48l-2.805-2.104a.72.72 0 0 0-.876.002l-3.788 2.874c-.505.383-1.165-.222-.826-.758z"
      />
    </svg>
  );
}

/* ───────────── Brand glyphs (single colour, currentColor) ───────────── */

export function FacebookGlyph({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden fill="currentColor">
      <path d="M9.101 23.691v-7.98H6.627v-3.667h2.474v-1.58c0-4.085 1.848-5.978 5.858-5.978.401 0 .955.042 1.468.103a8.68 8.68 0 0 1 1.141.195v3.325a8.623 8.623 0 0 0-.653-.036 26.805 26.805 0 0 0-.733-.009c-.707 0-1.259.096-1.675.309a1.686 1.686 0 0 0-.679.622c-.258.42-.374.995-.374 1.752v1.297h3.919l-.386 2.103-.287 1.564h-3.246v8.245C19.396 23.238 24 18.179 24 12.044c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.628 3.874 10.35 9.101 11.647Z" />
    </svg>
  );
}

export function YoutubeGlyph({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden fill="currentColor">
      <path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z" />
    </svg>
  );
}

export function TiktokGlyph({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden fill="currentColor">
      <path d="M12.525.02c1.31-.02 2.61-.01 3.91-.02.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.63.41-1.11 1.04-1.36 1.75-.21.51-.15 1.07-.14 1.61.24 1.64 1.82 3.02 3.5 2.87 1.12-.01 2.19-.66 2.77-1.61.19-.33.4-.67.41-1.06.1-1.79.06-3.57.07-5.36.01-4.03-.01-8.05.02-12.07z" />
    </svg>
  );
}

export function InstagramGlyph({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden fill="none" stroke="currentColor" strokeWidth={2.2}>
      <rect x="2.5" y="2.5" width="19" height="19" rx="5.5" />
      <circle cx="12" cy="12" r="4.4" />
      <circle cx="17.6" cy="6.4" r="1.25" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function TelegramGlyph({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden fill="currentColor">
      <path d="M11.944 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0a12 12 0 0 0-.056 0zm4.962 7.224c.1-.002.321.023.465.14a.506.506 0 0 1 .171.325c.016.093.036.306.02.472-.18 1.898-.962 6.502-1.36 8.627-.168.9-.499 1.201-.82 1.23-.696.065-1.225-.46-1.9-.902-1.056-.693-1.653-1.124-2.678-1.8-1.185-.78-.417-1.21.258-1.91.177-.184 3.247-2.977 3.307-3.23.007-.032.014-.15-.056-.212s-.174-.041-.249-.024c-.106.024-1.793 1.14-5.061 3.345-.48.33-.913.49-1.302.48-.428-.008-1.252-.241-1.865-.44-.752-.245-1.349-.374-1.297-.789.027-.216.325-.437.893-.663 3.498-1.524 5.83-2.529 6.998-3.014 3.332-1.386 4.025-1.627 4.476-1.635z" />
    </svg>
  );
}

/** Glyph for a channel (footer icons, admin preview). Zalo and Messenger keep their own colour marks. */
export function SocialGlyph({ k, className }: { k: SocialKey; className?: string }) {
  switch (k) {
    case 'facebook':
      return <FacebookGlyph className={className} />;
    case 'zalo':
      return <ZaloIcon className={className} />;
    case 'messenger':
      return <MessengerIcon className={className} />;
    case 'tiktok':
      return <TiktokGlyph className={className} />;
    case 'youtube':
      return <YoutubeGlyph className={className} />;
    case 'instagram':
      return <InstagramGlyph className={className} />;
    case 'telegram':
      return <TelegramGlyph className={className} />;
    case 'hotline':
      return <Phone className={className} strokeWidth={2.2} aria-hidden />;
  }
}

const BUBBLE_BG: Partial<Record<SocialKey, string>> = {
  facebook: 'bg-[#1877F2]',
  tiktok: 'bg-black',
  youtube: 'bg-[#FF0000]',
  instagram: 'bg-[radial-gradient(circle_at_30%_107%,#fdf497_0%,#fdf497_5%,#fd5949_45%,#d6249f_60%,#285AEB_90%)]',
  telegram: 'bg-[#229ED9]',
  hotline: 'bg-emerald-600',
};

/** Round brand-coloured face of a floating contact button (also used by the admin preview). */
export function SocialBubble({ k, className }: { k: SocialKey; className?: string }) {
  if (k === 'zalo') return <ZaloIcon className={cn('h-full w-full', className)} />;
  if (k === 'messenger') return <MessengerIcon className={cn('h-full w-full', className)} />;
  return (
    <span className={cn('grid h-full w-full place-items-center rounded-full text-white', BUBBLE_BG[k], className)}>
      <SocialGlyph k={k} className={k === 'facebook' || k === 'telegram' ? 'h-[52%] w-[52%]' : 'h-[46%] w-[46%]'} />
    </span>
  );
}

const fab =
  'grid h-11 w-11 cursor-pointer place-items-center rounded-full bg-white shadow-[0_8px_24px_rgba(13,33,73,0.18)] ring-1 ring-black/5 transition duration-200 hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:ring-vca-500 focus-visible:outline-none dark:bg-[#121a2c] dark:ring-white/10';

/** The logo is the button: no plate behind it, a soft lift and pulse rings around. */
const brandFab =
  'vca-wave relative isolate block h-[54px] w-[54px] cursor-pointer transition-transform duration-200 hover:-translate-y-0.5 hover:scale-[1.06] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-vca-500 active:scale-100 [filter:drop-shadow(0_6px_12px_rgba(8,30,80,0.35))]';

/** Plain brand bubble (no pulse rings) for the less urgent channels. */
const socialFab =
  'block h-12 w-12 cursor-pointer rounded-full transition-transform duration-200 hover:-translate-y-0.5 hover:scale-[1.06] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-vca-500 [filter:drop-shadow(0_6px_12px_rgba(8,30,80,0.3))]';

/** Chat channels get the pulse rings. */
const WAVE: Partial<Record<SocialKey, string>> = {
  zalo: 'rgba(0,104,255,0.45)',
  messenger: 'rgba(160,51,255,0.4)',
  hotline: 'rgba(5,150,105,0.4)',
};

/** With more channels than this, the stack collapses behind one "Liên hệ" button. */
const MAX_OPEN = 3;

export function FloatingActions({ settings, snow }: FloatingActionsProps) {
  // Only the channels the admin filled in (admin → Cài đặt chung) are shown.
  const channels = filledSocials(settings?.social);
  const collapsible = channels.length > MAX_OPEN;
  const [expanded, setExpanded] = useState(false);
  const showChannels = !collapsible || expanded;

  // "Back to top" appears once the visitor scrolls; the social stack slides up to make room for it
  // and drops back to the corner at the top of the page.
  const [showTop, setShowTop] = useState(false);
  useEffect(() => {
    let raf = 0;
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => setShowTop(window.scrollY > 480));
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('scroll', onScroll);
    };
  }, []);

  return (
    <div className="fixed right-4 bottom-5 z-50 flex flex-col items-center sm:right-5" data-snow-avoid>
      <div
        className={cn(
          'flex flex-col items-center gap-3.5 transition-transform duration-500 ease-[cubic-bezier(0.2,0.8,0.2,1)] motion-reduce:transition-none',
          showTop ? 'translate-y-0' : 'translate-y-[56px]',
        )}
      >
        {snow && (
          <AppTooltip content={snow.on ? 'Tắt tuyết rơi' : 'Bật tuyết rơi'}>
            <button
              type="button"
              onClick={snow.toggle}
              aria-pressed={snow.on}
              aria-label={snow.on ? 'Tắt hiệu ứng tuyết rơi' : 'Bật hiệu ứng tuyết rơi'}
              className={cn(fab, 'h-10 w-10', snow.on ? 'text-vca-600 dark:text-gold-300' : 'text-gray-400')}
            >
              <Snowflake className="h-[18px] w-[18px]" strokeWidth={1.75} />
            </button>
          </AppTooltip>
        )}

        {showChannels && channels.length > 0 && (
          <div id="vca-contact-channels" className="flex flex-col items-center gap-3.5">
            {channels.map((c, i) => (
              <AppTooltip key={c.key} content={c.label}>
                <a
                  href={c.href}
                  target={c.key === 'hotline' ? undefined : '_blank'}
                  rel={c.key === 'hotline' ? undefined : 'noopener noreferrer'}
                  aria-label={c.label}
                  data-social={c.key}
                  style={WAVE[c.key] ? { ['--wave' as string]: WAVE[c.key], ['--wave-radius' as string]: '50%' } : undefined}
                  className={cn(
                    WAVE[c.key] ? brandFab : socialFab,
                    i % 2 === 1 && '[&::after]:[animation-delay:1.5s] [&::before]:[animation-delay:0.4s]',
                  )}
                >
                  <SocialBubble k={c.key} />
                </a>
              </AppTooltip>
            ))}
          </div>
        )}

        {collapsible && (
          <AppTooltip content={expanded ? 'Đóng danh sách liên hệ' : 'Liên hệ với VCA'}>
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              aria-expanded={expanded}
              aria-controls="vca-contact-channels"
              aria-label={expanded ? 'Đóng danh sách liên hệ' : 'Mở danh sách liên hệ'}
              className={cn(fab, 'bg-vca-800 hover:bg-vca-700 dark:bg-vca-700 h-[54px] w-[54px] text-white ring-0')}
            >
              {expanded ? <X className="h-5 w-5" /> : <MessageCircle className="h-6 w-6" />}
            </button>
          </AppTooltip>
        )}
      </div>

      <AppTooltip content="Lên đầu trang">
        <button
          type="button"
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          aria-label="Lên đầu trang"
          tabIndex={showTop ? 0 : -1}
          aria-hidden={!showTop}
          className={cn(
            fab,
            'bg-vca-900 hover:bg-vca-700 dark:bg-vca-700 mt-3.5 h-[42px] w-[42px] text-white ring-0 transition-[opacity,transform] duration-500',
            showTop ? 'translate-y-0 scale-100 opacity-100' : 'pointer-events-none translate-y-3 scale-75 opacity-0',
          )}
        >
          <ArrowUp className="h-[18px] w-[18px]" strokeWidth={2} />
        </button>
      </AppTooltip>
    </div>
  );
}
