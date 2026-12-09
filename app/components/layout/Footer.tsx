import type { SiteSettings } from '~/.server/services/settings.service';
import { Link } from 'react-router';
import { ChevronDown } from 'lucide-react';
import { SocialGlyph } from '~/components/layout/FloatingActions';
import { CandyCane, Stocking } from '~/components/xmas/decor';
import { filledSocials } from '~/lib/general-settings';
import { DEFAULT_CONTENT, renderCopyright } from '~/lib/site-content';

interface FooterProps {
  settings?: SiteSettings;
  xmas?: boolean;
}

export function Footer({ settings, xmas = false }: FooterProps) {
  const brandName = settings?.site?.name || 'VCA TCG';
  // Same channels as the floating contact buttons (admin → Cài đặt chung); blank ones are hidden.
  const channels = filledSocials(settings?.social);
  const hotline = channels.find((c) => c.key === 'hotline');
  const phone = hotline ? (settings?.social?.hotline ?? '') : '';
  const email = settings?.footer?.email || '';
  const address = settings?.footer?.address || '';
  const content = settings?.content ?? DEFAULT_CONTENT;
  const shopOn = settings?.features?.shop ?? true;
  const gradingOn = settings?.features?.grading ?? true;
  // Links into a switched-off area are hidden, so the footer never points at a redirect.
  const isLive = (href: string) =>
    !((!shopOn && /^\/(products|cart|checkout|account\/orders)(\/|$)/.test(href)) || (!gradingOn && /^\/grading(\/|$)/.test(href)));
  const columns = content.footerColumns
    .map((col) => ({ ...col, links: col.links.filter((l) => isLive(l.href)) }))
    .filter((col) => col.links.length > 0);

  const social = channels.filter((c) => c.key !== 'hotline');

  return (
    <footer className="bg-vca-950 relative mt-auto text-[#c9d2e3]">
      {xmas && (
        <>
          {/* snow resting on the footer's top edge */}
          <svg
            aria-hidden
            viewBox="0 0 1440 28"
            preserveAspectRatio="none"
            className="pointer-events-none absolute inset-x-0 -top-px block h-[22px] w-full"
          >
            <path
              d="M0 0 H1440 V10 C1360 22 1300 14 1220 18 C1120 24 1060 12 960 16 C860 20 800 26 700 18 C600 10 540 22 440 20 C340 18 280 8 180 14 C110 18 50 24 0 16 Z"
              fill="#f6f4ef"
            />
          </svg>
          <div aria-hidden className="pointer-events-none absolute top-3 right-[6%] hidden gap-5 md:flex">
            <Stocking className="vca-sway h-[74px] w-[48px]" color="#c81e2c" />
            <Stocking className="vca-sway h-[64px] w-[42px] [animation-delay:-1.6s]" color="#17397d" />
            <Stocking className="vca-sway h-[70px] w-[46px] [animation-delay:-3s]" color="#b98f44" />
          </div>
        </>
      )}

      <div
        className={`container grid grid-cols-1 gap-6 pb-6 sm:grid-cols-2 sm:gap-10 sm:pb-10 lg:grid-cols-[1.35fr_1fr_1fr_1fr] ${xmas ? 'pt-10 sm:pt-16 md:pt-28' : 'pt-10 sm:pt-16'}`}
      >
        <div>
          <Link to="/" className="mb-4 inline-flex items-center gap-3 sm:mb-5">
            <span className="grid h-11 place-items-center rounded-[10px] bg-white px-2">
              <img src={settings?.site?.logoUrl || '/logo-vca-mark.png'} alt="" className="h-[30px] w-auto object-contain" />
            </span>
            <span>
              <span className="font-display block text-xl leading-none font-semibold text-white">{brandName}</span>
              <span className="text-gold-300 mt-1.5 block text-[9.5px] font-semibold tracking-[0.26em]">MYSTERY CARD CLUB</span>
            </span>
          </Link>
          <p className="mb-4 line-clamp-3 max-w-[340px] text-[13px] leading-[1.7] text-[#9aa7c0] sm:mb-5 sm:line-clamp-none sm:leading-[1.75]">
            {content.footerAbout}
          </p>
          <dl className="space-y-1.5 text-[13px]">
            {phone && (
              <div className="flex gap-2">
                <dt className="w-16 shrink-0 text-[#7f8ca6]">Hotline</dt>
                <dd>
                  <a href={hotline!.href} className="hover:text-gold-300 text-white">
                    {phone}
                  </a>
                </dd>
              </div>
            )}
            {email && (
              <div className="flex gap-2">
                <dt className="w-16 shrink-0 text-[#7f8ca6]">Email</dt>
                <dd>
                  <a href={`mailto:${email}`} className="hover:text-gold-300 text-white">
                    {email}
                  </a>
                </dd>
              </div>
            )}
            {address && (
              <div className="flex gap-2">
                <dt className="w-16 shrink-0 text-[#7f8ca6]">Địa chỉ</dt>
                <dd className="text-white/90">{address}</dd>
              </div>
            )}
          </dl>
          {social.length > 0 && (
            <div className="mt-4 flex items-center gap-2.5 sm:mt-5">
              {social.map((s) => (
                <a
                  key={s.key}
                  href={s.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={s.label}
                  data-social={s.key}
                  className="grid h-[34px] w-[34px] place-items-center overflow-hidden rounded-[9px] bg-white/[0.07] text-white/80 ring-1 ring-white/10 transition hover:bg-white/15 hover:text-white"
                >
                  <SocialGlyph
                    k={s.key}
                    className={s.key === 'zalo' || s.key === 'messenger' ? 'h-[26px] w-[26px]' : 'h-[18px] w-[18px]'}
                  />
                </a>
              ))}
            </div>
          )}
        </div>

        {/* Phones: each column is one row that opens on tap, so the footer stays about a screen tall. */}
        <div className="divide-y divide-white/[0.08] border-y border-white/[0.08] sm:hidden">
          {columns.map((col, i) => (
            <details key={`m-${i}-${col.title}`} className="group">
              <summary className="text-gold-300 flex h-12 cursor-pointer list-none items-center justify-between text-[11.5px] font-semibold tracking-[0.2em] uppercase [&::-webkit-details-marker]:hidden">
                {col.title}
                <ChevronDown className="h-4 w-4 text-white/50 transition-transform duration-200 group-open:rotate-180" />
              </summary>
              <ul className="grid grid-cols-2 gap-x-4 gap-y-2.5 pb-4">
                {col.links.map((l, j) => (
                  <li key={`${j}-${l.href}`}>
                    <FooterLink href={l.href} label={l.label} />
                  </li>
                ))}
              </ul>
            </details>
          ))}
        </div>

        {columns.map((col, i) => (
          <nav key={`${i}-${col.title}`} aria-label={col.title} className="hidden sm:block">
            <h3 className="text-gold-300 mb-4 text-[11px] font-semibold tracking-[0.22em] uppercase">{col.title}</h3>
            <ul className="space-y-2.5">
              {col.links.map((l, j) => (
                <li key={`${j}-${l.href}`}>
                  <FooterLink href={l.href} label={l.label} />
                </li>
              ))}
            </ul>
          </nav>
        ))}
      </div>

      <div className="border-t border-white/[0.08]">
        <div className="container flex flex-col items-center justify-between gap-1.5 px-16 pt-4 pb-20 text-center text-[11.5px] text-[#7f8ca6] sm:flex-row sm:gap-3 sm:px-6 sm:py-5 sm:text-left sm:text-xs">
          <span>{renderCopyright(content.copyright, brandName)}</span>
          <span className="flex items-center gap-2">
            {xmas && <CandyCane className="h-5 w-3" />}
            {content.disclaimer}
          </span>
        </div>
      </div>
    </footer>
  );
}

function FooterLink({ href, label }: { href: string; label: string }) {
  const cls = 'text-[13.5px] text-[#b4bfd4] transition hover:text-white';
  return href.startsWith('/') ? (
    <Link to={href} className={cls}>
      {label}
    </Link>
  ) : (
    <a href={href} target="_blank" rel="noopener noreferrer" className={cls}>
      {label}
    </a>
  );
}
