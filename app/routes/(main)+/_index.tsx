import type { ReactNode } from 'react';
import type { Route } from './+types/_index';
import type { PublicMysteryPack } from '~/.server/services/mystery.service';
import type { SiteFeatures } from '~/.server/services/settings.service';
import type { CardRailHandle } from '~/components/mystery/CardRail';
import type { RecentPull } from '~/components/mystery/RecentPullsFlip';
import type { PriceTier } from '~/lib/mystery';
import type { SiteContent } from '~/lib/site-content';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useOutletContext, useRevalidator, useSearchParams } from 'react-router';
import { ArrowRight, ChevronLeft, ChevronRight, Eye, Hand, Loader2, ScrollText, ShieldCheck, Truck, Wallet } from 'lucide-react';
import { toast } from 'sonner';
import { useSnapshot } from 'valtio';
import { getDb } from '~/.server/db';
import { getOptionalUserId } from '~/.server/guard';
import { cached } from '~/.server/isolate-cache';
import { getHomepagePack, listRecentPublicPulls } from '~/.server/services/mystery.service';
import { getWalletBalance } from '~/.server/services/wallet.service';
import { notifyWalletChanged } from '~/components/layout/WalletChip';
import { CardArt, FoilFrame } from '~/components/mystery/CardArt';
import { CardDetailDialog } from '~/components/mystery/CardDetailDialog';
import { CardRail } from '~/components/mystery/CardRail';
import { PackSpinner } from '~/components/mystery/PackSpinner';
import { RecentPullsFlip } from '~/components/mystery/RecentPullsFlip';
import { AppTooltip } from '~/components/ui/app-tooltip';
import { Button } from '~/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '~/components/ui/dialog';
import { CandyCane, ChristmasTree, GiftBox, HangingBauble, SnowDrift } from '~/components/xmas/decor';
import { apiErrorMessage, http } from '~/lib/http';
import { formatBps, formatRate, perPullPrice, RARITY_META, savingPct } from '~/lib/mystery';
import { DEFAULT_CONTENT } from '~/lib/site-content';
import { store } from '~/lib/store';
import { cn } from '~/lib/utils';
import { formatVnd } from '~/lib/wallet';

export async function loader({ request, context }: Route.LoaderArgs) {
  const db = getDb(context) as any;
  const userId = await getOptionalUserId(request, context);
  const [pack, recent, walletBalance] = await Promise.all([
    getHomepagePack(db),
    // Same feed for everyone: one D1 read per isolate every 15s instead of one per page view.
    cached('home:recent-pulls', 15_000, () => listRecentPublicPulls(db, 14)),
    userId ? getWalletBalance(db, userId).catch(() => null) : Promise.resolve(null),
  ]);
  return { pack, recent, walletBalance };
}

export const meta: Route.MetaFunction = ({ matches }) => {
  // SEO copy comes from the layout loader's settings (admin → Nội dung website → SEO).
  const layout = matches.find((m) => (m as { data?: { settings?: { content?: SiteContent } } } | undefined)?.data?.settings);
  const c = (layout?.data as { settings?: { content?: SiteContent } } | undefined)?.settings?.content ?? DEFAULT_CONTENT;
  return [
    { title: 'VCA TCG — Túi mù thẻ Pokémon TCG, tỷ lệ công khai từng lá' },
    { name: 'description', content: c.seoDescription },
    { property: 'og:title', content: 'VCA TCG — Túi mù thẻ Pokémon TCG' },
    { property: 'og:description', content: c.seoDescription },
    { property: 'og:type', content: 'website' },
    ...(c.ogImageUrl ? [{ property: 'og:image', content: c.ogImageUrl }] : []),
  ];
};

type Card = PublicMysteryPack['cards'][number];

interface PullResult {
  pullId: string;
  name: string;
  rarity: string;
  imageUrl: string | null;
  rateBps: number;
}

function RailCard({ c }: { c: Card }) {
  return (
    <figure className="group w-[124px]">
      <FoilFrame className="p-[4px] shadow-[0_14px_24px_-12px_rgba(0,0,0,0.6)] transition-transform duration-300 group-hover:-translate-y-1.5">
        <CardArt name={c.name} rarity={c.rarity} imageUrl={c.imageUrl} className="h-[164px]" small />
      </FoilFrame>
      <figcaption className="mt-2 flex items-center gap-1.5 px-0.5 text-[11px] text-white/70">
        <i className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: RARITY_META[c.rarity]?.color }} />
        <span className="truncate">{c.name}</span>
      </figcaption>
    </figure>
  );
}

function Stat({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0 px-3 first:pl-0 last:pr-0">
      <dt className="text-[10.5px] font-semibold tracking-[0.12em] text-[#8a7a58] uppercase">{label}</dt>
      <dd className="text-vca-950 mt-1 truncate text-[15.5px] leading-tight font-bold tabular-nums sm:text-[18px]">{children}</dd>
    </div>
  );
}

export default function MysteryHomePage({ loaderData }: Route.ComponentProps) {
  const { pack, recent, walletBalance } = loaderData as unknown as {
    pack: PublicMysteryPack | null;
    recent: RecentPull[];
    walletBalance: number | null;
  };
  const outlet = (useOutletContext<{ xmas?: boolean; settings?: { content?: SiteContent; features?: SiteFeatures } }>() ?? {}) as {
    xmas?: boolean;
    settings?: { content?: SiteContent; features?: SiteFeatures };
  };
  const xmas = outlet.xmas;
  const content = outlet.settings?.content ?? DEFAULT_CONTENT;
  const openPaused = outlet.settings?.features?.mysteryOpen === false;
  const snap = useSnapshot(store);
  const navigate = useNavigate();
  const revalidator = useRevalidator();
  /** Pull count of the tier being opened (null = idle). */
  const [opening, setOpening] = useState<number | null>(null);
  const [results, setResults] = useState<PullResult[] | null>(null);
  const [spinning, setSpinning] = useState<PullResult[] | null>(null);
  // Full card list & odds live on their own page (same tab; Back returns to the pack).
  const oddsHref = pack ? `/ty-le?pack=${encodeURIComponent(pack.slug ?? pack.id)}` : '/ty-le';
  const showOdds = () => navigate(oddsHref);
  const [detail, setDetail] = useState<Card | null>(null);
  const railA = useRef<CardRailHandle | null>(null);
  const railB = useRef<CardRailHandle | null>(null);

  const cards = pack?.cards ?? [];
  const drawable = cards.filter((c) => c.drawable);
  const spinPool = useMemo(
    () => drawable.map((c) => ({ name: c.name, rarity: c.rarity, imageUrl: c.imageUrl, ratePct: c.ratePct })),
    [pack?.id, cards.length],
  ); // eslint-disable-line react-hooks/exhaustive-deps
  // One button per price tier set by the admin; the tier price is exactly what the server charges.
  const tiers: PriceTier[] = pack?.priceTiers ?? [];
  const singlePrice = tiers.find((t) => t.pulls === 1)?.price ?? pack?.price ?? 0;
  const stockPct = pack?.totalStock ? Math.max(0, Math.min(100, (pack.remainingStock / pack.totalStock) * 100)) : 0;
  const topOdds = drawable
    .slice()
    .sort((a, b) => a.ratePct - b.ratePct)
    .slice(0, 3);

  const status = !pack
    ? { label: 'Sắp mở bán', tone: 'bg-[#efe9dc] text-[#7a6a48]', dot: 'bg-[#b8a57c]' }
    : pack.remainingStock <= 0
      ? { label: 'Đã bán hết', tone: 'bg-ruby-50 text-ruby-700', dot: 'bg-ruby-500' }
      : pack.openable
        ? { label: 'Đang mở bán', tone: 'bg-[#e6f2ea] text-[#1f6b3f]', dot: 'bg-[#2e9b5a]' }
        : { label: 'Tạm ngưng', tone: 'bg-[#efe9dc] text-[#7a6a48]', dot: 'bg-[#b8a57c]' };

  // Deep link from header search: /?card=<packCardId> opens that card's detail.
  const [searchParams, setSearchParams] = useSearchParams();
  const linkedCard = searchParams.get('card');
  useEffect(() => {
    if (!linkedCard) return;
    const hit = cards.find((c) => c.id === linkedCard);
    if (hit) setDetail(hit);
    setSearchParams(
      (p) => {
        p.delete('card');
        return p;
      },
      { replace: true, preventScrollReset: true },
    );
  }, [linkedCard]); // eslint-disable-line react-hooks/exhaustive-deps

  const rowA = cards.filter((_, i) => i % 2 === 0);
  const rowB = cards.filter((_, i) => i % 2 === 1);

  const handleOpen = async (tier: PriceTier) => {
    if (!pack || opening != null) return;
    const cost = tier.price;
    if (pack.remainingStock < tier.pulls) {
      toast.info(`Túi chỉ còn ${pack.remainingStock} lượt, bạn chọn gói nhỏ hơn nhé`);
      return;
    }
    if (openPaused) {
      toast.info('VCA đang tạm ngưng mở túi, bạn quay lại sau nhé');
      return;
    }
    if (!snap.user) {
      toast.info('Đăng nhập để mở túi, chỉ mất vài giây');
      navigate('/login');
      return;
    }
    if (walletBalance != null && walletBalance < cost) {
      toast.error(`Số dư ví chưa đủ, cần ${formatVnd(cost)}`, {
        action: { label: 'Nạp ví', onClick: () => navigate('/account/wallet') },
      });
      return;
    }
    setDetail(null);
    setOpening(tier.pulls);
    const started = Date.now();
    try {
      const res = await http.post<{ results: PullResult[] }>(`/api/mystery/packs/${pack.id}/open`, { quantity: tier.pulls });
      // Keep the shake visible briefly so the reveal feels intentional.
      await new Promise((r) => setTimeout(r, Math.max(0, 450 - (Date.now() - started))));
      setSpinning(res.data.results);
      revalidator.revalidate();
      notifyWalletChanged();
    } catch (err: any) {
      toast.error(apiErrorMessage(err, 'Chưa mở được túi, bạn thử lại giúp VCA nhé'));
      revalidator.revalidate();
    } finally {
      setOpening(null);
    }
  };

  const nudge = (dir: 1 | -1) => {
    railA.current?.nudge(dir);
    railB.current?.nudge(dir === 1 ? -1 : 1);
  };

  const best = results?.slice().sort((a, b) => a.rateBps - b.rateBps)[0];

  return (
    <div className="text-vca-950 dark:bg-vca-950 bg-[#f6f4ef]">
      {/* ── HERO: fits one screen at 100% zoom on a 1080p display ─────────── */}
      <section className="bg-vca-950 relative isolate overflow-clip text-white">
        {content.heroImageUrl && (
          <img src={content.heroImageUrl} alt="" aria-hidden className="absolute inset-0 -z-20 h-full w-full object-cover" />
        )}
        <div
          className={cn(
            'absolute inset-0 -z-10',
            content.heroImageUrl
              ? 'bg-[radial-gradient(ellipse_80%_70%_at_78%_0%,#1d3f86e0_0%,#0d2149eb_45%,#081530f5_80%)]'
              : 'bg-[radial-gradient(ellipse_80%_70%_at_78%_0%,#1d3f86_0%,#0d2149_45%,#081530_80%)]',
          )}
        />
        <div className="vca-stars absolute inset-0 -z-10 opacity-[0.22]" />
        <div className="bg-gold-400/10 absolute -bottom-40 left-[20%] -z-10 h-[360px] w-[620px] rounded-full blur-[110px]" />

        {xmas && (
          <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 z-0 hidden 2xl:block">
            <HangingBauble className="absolute top-0 left-[1.5%]" length={46} color="#c81e2c" />
            <HangingBauble className="absolute top-0 left-[4.5%] [animation-delay:-2s]" length={20} color="#d1aa5f" />
            <HangingBauble className="absolute top-0 right-[1.5%] [animation-delay:-3s]" length={52} color="#c81e2c" />
            <HangingBauble className="absolute top-0 right-[4.5%] [animation-delay:-0.5s]" length={24} color="#2f5bb3" />
          </div>
        )}

        <div className="relative container pt-8 pb-14">
          {/* Headline row */}
          <div className="mb-6 grid items-end gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,400px)] lg:gap-10">
            <div>
              <p className="text-gold-300 mb-2.5 flex items-center gap-3 text-[11px] font-semibold tracking-[0.28em] uppercase">
                <span className="bg-gold-300/60 h-px w-8" />
                {xmas && content.heroEyebrow === DEFAULT_CONTENT.heroEyebrow
                  ? `Mùa Giáng sinh · ${content.heroEyebrow}`
                  : content.heroEyebrow}
              </p>
              <h1 className="font-display text-[30px] leading-[1.15] font-medium sm:text-[38px] xl:text-[42px]">
                {content.heroTitle} <em className="vca-foil not-italic">{content.heroTitleAccent}</em>
              </h1>
            </div>
            <p className="text-[14px] leading-[1.7] text-[#b9c5dd]">{content.heroLede}</p>
          </div>

          <div className="grid items-stretch gap-5 lg:grid-cols-[minmax(0,420px)_minmax(0,1fr)]">
            {/* Pack panel */}
            <div
              className={cn(
                'vca-paper text-vca-950 relative flex flex-col rounded-[20px] p-5 shadow-[0_40px_80px_-30px_rgba(0,0,0,0.75)] sm:p-6',
                opening != null && 'vca-shake',
              )}
            >
              <div className="border-gold-400/45 pointer-events-none absolute inset-[6px] rounded-[15px] border" />

              <div className="relative flex flex-col-reverse items-start gap-2 sm:flex-row sm:justify-between sm:gap-4">
                <div className="min-w-0">
                  <p className="text-gold-600 text-[10.5px] font-semibold tracking-[0.2em] uppercase">
                    Mystery pack{pack?.label ? ` · ${pack.label}` : ''}
                  </p>
                  <h2 className="font-display mt-1 text-[23px] leading-tight font-semibold">
                    {pack?.name ?? 'Túi mù mới sắp lên kệ'}
                  </h2>
                </div>
                <span
                  className={cn(
                    'inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold',
                    status.tone,
                  )}
                >
                  <i className={cn('h-1.5 w-1.5 rounded-full', status.dot)} />
                  {status.label}
                </span>
              </div>
              <p className="relative mt-1.5 line-clamp-2 text-[13px] leading-relaxed text-[#6b7286]">
                {pack?.description || 'Đội ngũ VCA đang chuẩn bị combo tiếp theo. Bạn quay lại sau ít phút nhé.'}
              </p>

              <dl className="divide-gold-400/30 border-gold-400/30 relative mt-4 grid grid-cols-3 divide-x border-y py-3">
                <Stat label="Giá 1 lượt">{pack ? formatVnd(pack.price) : '—'}</Stat>
                <Stat label="Còn lại">
                  {pack ? pack.remainingStock.toLocaleString('vi-VN') : '—'}
                  <span className="ml-0.5 text-[12px] font-medium text-[#8b8f9c]">
                    /{pack ? pack.totalStock.toLocaleString('vi-VN') : '—'}
                  </span>
                </Stat>
                <Stat label="Đã mở">{(pack?.openedCount ?? 0).toLocaleString('vi-VN')}</Stat>
              </dl>
              <div
                className="bg-vca-900/10 relative mt-2.5 h-[5px] overflow-hidden rounded-full"
                role="progressbar"
                aria-label="Lượt còn lại"
                aria-valuenow={Math.round(stockPct)}
                aria-valuemin={0}
                aria-valuemax={100}
              >
                <div
                  className="from-gold-500 to-gold-300 h-full rounded-full bg-gradient-to-r transition-[width] duration-500"
                  style={{ width: `${stockPct}%` }}
                />
              </div>

              {/* One button per price tier, kept high so it's visible without scrolling */}
              <div id="mo-tui" className="relative mt-5 scroll-mt-28">
                <div className="text-vca-900 mb-2 flex items-center justify-between text-[11px] font-semibold tracking-[0.14em] uppercase">
                  <span>Chọn số lượt mở</span>
                  {pack && pack.remainingStock > 0 && pack.remainingStock < (tiers[tiers.length - 1]?.pulls ?? 1) && (
                    <span className="tracking-normal text-[#7a8196] normal-case">Còn {pack.remainingStock} lượt</span>
                  )}
                </div>
                {pack && tiers.length > 0 ? (
                  <div className={cn('grid gap-2', tiers.length === 1 ? 'grid-cols-1' : 'grid-cols-2')}>
                    {tiers.map((t, i) => {
                      const save = savingPct(t, singlePrice);
                      const tooFew = pack.remainingStock < t.pulls;
                      const busyThis = opening === t.pulls;
                      const primary = i === 0;
                      return (
                        <Button
                          key={t.pulls}
                          type="button"
                          disabled={!pack.openable || opening != null || openPaused || tooFew}
                          onClick={() => handleOpen(t)}
                          aria-label={`Mở ${t.pulls} lượt, ${formatVnd(t.price)}${save > 0 ? `, tiết kiệm ${save.toFixed(0)}%` : ''}`}
                          className={cn(
                            'relative h-auto min-h-[52px] w-full min-w-0 flex-col items-center justify-center gap-0 rounded-xl px-3 py-2 text-white transition hover:brightness-110 active:translate-y-px',
                            primary || tiers.length === 1
                              ? 'bg-[linear-gradient(180deg,#d42735,#a3172a)] shadow-[inset_0_1px_0_rgba(255,255,255,0.25),inset_0_0_0_1px_rgba(226,196,131,0.45),0_14px_26px_-12px_rgba(184,25,42,0.85)]'
                              : 'bg-vca-900 hover:bg-vca-800 shadow-[inset_0_0_0_1px_rgba(226,196,131,0.35)]',
                            tiers.length % 2 === 1 && i === 0 && tiers.length > 1 && 'col-span-2',
                          )}
                        >
                          {save >= 1 && (
                            <span className="bg-gold-400 text-vca-950 absolute -top-2 right-2 rounded-full px-1.5 py-px text-[10.5px] font-bold shadow-sm">
                              −{save.toFixed(0)}%
                            </span>
                          )}
                          <span className="flex items-center gap-1.5 text-[14.5px] font-semibold">
                            {busyThis && <Loader2 className="h-4 w-4 animate-spin" />}
                            {busyThis ? 'Đang xé túi…' : `Mở ${t.pulls} lượt`}
                          </span>
                          <span className="text-[12px] font-medium text-white/85 tabular-nums">
                            {formatVnd(t.price)}
                            {t.pulls > 1 && (
                              <span className="block text-[11px] text-white/60 sm:inline sm:text-[12px]">
                                <span className="hidden sm:inline"> · </span>
                                {formatVnd(perPullPrice(t))}/lượt
                              </span>
                            )}
                          </span>
                        </Button>
                      );
                    })}
                  </div>
                ) : (
                  <Button type="button" disabled className="h-[50px] w-full rounded-xl">
                    Chưa mở bán
                  </Button>
                )}
                {openPaused && (
                  <p className="text-ruby-700 mt-2 text-[12.5px] font-semibold">VCA đang tạm ngưng mở túi, bạn quay lại sau nhé.</p>
                )}
                <p className="mt-2.5 text-[12.5px] text-[#6b7286]">
                  {pack ? (
                    walletBalance != null ? (
                      <>
                        Trừ từ ví VCA · số dư <b className="text-vca-950 tabular-nums">{formatVnd(walletBalance)}</b>
                        <span className="mx-1.5 text-[#c2b79c]">·</span>
                        <Link to="/account/wallet" className="text-vca-700 font-semibold underline-offset-4 hover:underline">
                          Nạp thêm
                        </Link>
                      </>
                    ) : (
                      <>
                        <Link to="/login" className="text-vca-700 font-semibold underline-offset-4 hover:underline">
                          Đăng nhập
                        </Link>{' '}
                        hoặc{' '}
                        <Link to="/register" className="text-vca-700 font-semibold underline-offset-4 hover:underline">
                          tạo tài khoản miễn phí
                        </Link>{' '}
                        để mở túi.
                      </>
                    )
                  ) : (
                    'Chưa có túi nào đang mở bán.'
                  )}
                </p>
              </div>

              {/* Odds summary */}
              <div className="relative mt-auto pt-4">
                <div className="mb-2 flex items-baseline justify-between gap-3">
                  <h3 className="text-vca-900 text-[11px] font-semibold tracking-[0.14em] uppercase">Lá hiếm nhất & tỷ lệ</h3>
                  {cards.length > 0 && (
                    <Link to={oddsHref} className="text-vca-700 text-[12.5px] font-semibold underline-offset-4 hover:underline">
                      Xem đủ {cards.length} lá
                    </Link>
                  )}
                </div>
                <div className="bg-vca-900/10 flex h-1.5 overflow-hidden rounded-full">
                  {drawable.map((c) => (
                    <i key={c.id} className="h-full" style={{ width: `${c.ratePct}%`, background: RARITY_META[c.rarity]?.color }} />
                  ))}
                </div>
                <ul className="mt-2 space-y-0.5">
                  {topOdds.length ? (
                    topOdds.map((c) => (
                      <li key={c.id}>
                        <button
                          type="button"
                          onClick={() => setDetail(c)}
                          className="hover:text-vca-700 flex w-full items-center gap-2 rounded-md py-0.5 text-left text-[12.5px]"
                        >
                          <i className="h-2 w-2 shrink-0 rounded-full" style={{ background: RARITY_META[c.rarity]?.color }} />
                          <span className="truncate text-[#3a4258]">{c.name}</span>
                          <span className="ml-auto font-semibold tabular-nums">{formatRate(c.ratePct)}</span>
                        </button>
                      </li>
                    ))
                  ) : (
                    <li className="text-[12.5px] text-[#8b8f9c]">Tỷ lệ sẽ hiện khi túi được mở bán.</li>
                  )}
                </ul>
              </div>
            </div>

            {/* Right column: live feed + card showcase */}
            <div className="relative flex min-w-0 flex-col gap-4">
              {recent.length > 0 && <RecentPullsFlip items={recent} />}

              <div className="relative flex flex-1 flex-col overflow-hidden rounded-[20px] border border-white/10 bg-white/[0.035] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]">
                <div className="flex items-center justify-between gap-3 px-5 pt-4 pb-3">
                  <div className="min-w-0">
                    <h2 className="font-display text-[21px] leading-tight font-medium">Những lá bài đang chờ bạn</h2>
                    <p className="mt-0.5 flex items-center gap-1.5 text-[12px] text-white/55">
                      <Hand className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} /> Kéo hoặc vuốt để lướt, chạm vào thẻ để xem chi
                      tiết
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <AppTooltip content="Lướt ngược lại" side="top">
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        aria-label="Lướt về trước"
                        onClick={() => nudge(-1)}
                        className="hidden h-9 w-9 rounded-full border border-white/15 text-white hover:bg-white/10 hover:text-white sm:inline-flex"
                      >
                        <ChevronLeft className="h-4 w-4" />
                      </Button>
                    </AppTooltip>
                    <AppTooltip content="Lướt tới" side="top">
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        aria-label="Lướt tới"
                        onClick={() => nudge(1)}
                        className="hidden h-9 w-9 rounded-full border border-white/15 text-white hover:bg-white/10 hover:text-white sm:inline-flex"
                      >
                        <ChevronRight className="h-4 w-4" />
                      </Button>
                    </AppTooltip>
                    {cards.length > 0 && (
                      <AppTooltip content="Xem danh sách đầy đủ và tỷ lệ từng lá" side="top">
                        <Button
                          asChild
                          variant="ghost"
                          className="text-gold-200 ml-1 h-9 rounded-full border border-white/15 px-3.5 text-[12.5px] font-semibold hover:bg-white/10 hover:text-white"
                        >
                          <Link to={oddsHref}>
                            <Eye className="h-4 w-4" strokeWidth={1.75} /> Tỷ lệ
                          </Link>
                        </Button>
                      </AppTooltip>
                    )}
                  </div>
                </div>

                {cards.length === 0 ? (
                  <div className="grid flex-1 place-items-center px-8 py-16 text-center text-sm text-white/60">
                    Danh sách lá bài sẽ xuất hiện khi túi được mở bán.
                  </div>
                ) : (
                  <div className="relative flex flex-1 flex-col justify-center gap-4 pb-4">
                    <div className="pointer-events-none absolute inset-y-0 left-0 z-10 w-12 bg-gradient-to-r from-[#0b1c40] to-transparent" />
                    <div className="pointer-events-none absolute inset-y-0 right-0 z-10 w-12 bg-gradient-to-l from-[#0b1c40] to-transparent" />
                    <CardRail
                      label="Dải thẻ hàng trên"
                      items={rowA.length ? rowA : cards}
                      getKey={(c) => c.id}
                      renderItem={(c) => <RailCard c={c} />}
                      onSelect={setDetail}
                      handleRef={railA}
                    />
                    <CardRail
                      label="Dải thẻ hàng dưới"
                      items={rowB.length ? rowB : cards}
                      getKey={(c) => c.id}
                      renderItem={(c) => <RailCard c={c} />}
                      onSelect={setDetail}
                      direction={-1}
                      speed={22}
                      handleRef={railB}
                    />
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        <SnowDrift className="absolute inset-x-0 -bottom-px" fill="#f6f4ef" />
      </section>

      {/* ── HOW IT WORKS ────────────────────────────────────────────────── */}
      <section className="relative container py-20">
        {xmas && (
          <div aria-hidden className="pointer-events-none absolute top-6 right-6 hidden items-end gap-1 xl:flex">
            <GiftBox className="vca-float h-[46px] w-[46px] [animation-delay:-2s]" box="#c81e2c" ribbon="#e2c483" />
            <ChristmasTree className="h-[120px] w-[86px]" />
            <GiftBox className="h-[54px] w-[54px]" box="#17397d" ribbon="#e2c483" />
          </div>
        )}
        <div className="mb-12 max-w-[640px]">
          <p className="text-gold-600 text-[11px] font-semibold tracking-[0.3em] uppercase">Cách hoạt động</p>
          <h2 className="font-display text-vca-950 mt-3 text-[32px] leading-[1.15] font-medium sm:text-[38px] dark:text-white">
            Từ ví VCA đến lá bài trên tay, chỉ ba bước
          </h2>
          <p className="mt-4 text-[15px] leading-[1.75] text-[#5d6680] dark:text-[#b9c5dd]">
            Không cần chờ hộp về mới được bóc. Bạn mở túi ngay trên web, thẻ trúng được ghi nhận tức thì, còn thẻ thật được VCA cất
            giữ cẩn thận cho tới lúc bạn yêu cầu giao.
          </p>
        </div>
        <ol className="bg-vca-900/10 grid gap-px overflow-hidden rounded-[20px] md:grid-cols-3 dark:bg-white/10">
          {[
            {
              n: '01',
              t: 'Nạp ví VCA',
              d: 'Chuyển khoản với mã nạp riêng của bạn. Tiền vào ví ngay khi giao dịch được xác nhận, không cần nhắn tin chờ duyệt.',
              to: '/account/wallet',
              cta: 'Mở ví VCA',
            },
            {
              n: '02',
              t: 'Chọn túi và mở',
              d: 'Xem trước từng lá cùng tỷ lệ, chọn số túi rồi xé. Mỗi lượt mở được lưu kèm tỷ lệ tại đúng thời điểm quay.',
              to: '/account/mystery-history',
              cta: 'Xem lịch sử quay',
            },
            {
              n: '03',
              t: 'Nhận thẻ thật',
              d: 'Gom những lá bạn muốn cầm trên tay vào một đơn, điền địa chỉ và theo dõi đến khi thẻ tới nơi.',
              to: '/account/deliveries',
              cta: 'Đơn giao thẻ',
            },
          ].map((s) => (
            <li
              key={s.n}
              className="group hover:bg-ivory dark:bg-vca-900 dark:hover:bg-vca-800 flex flex-col bg-white p-8 transition-colors"
            >
              <span className="font-display text-gold-400 text-[44px] leading-none font-medium">{s.n}</span>
              <h3 className="text-vca-950 mt-5 text-lg font-semibold dark:text-white">{s.t}</h3>
              <p className="mt-2 flex-1 text-[14px] leading-[1.7] text-[#5d6680] dark:text-[#b9c5dd]">{s.d}</p>
              <Link
                to={s.to}
                className="text-vca-700 hover:text-vca-900 dark:text-gold-300 dark:hover:text-gold-200 mt-6 inline-flex items-center gap-1.5 text-[13px] font-semibold"
              >
                {s.cta} <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" strokeWidth={2} />
              </Link>
            </li>
          ))}
        </ol>
      </section>

      {/* ── PROMISES ────────────────────────────────────────────────────── */}
      <section className="vca-paper border-vca-900/[0.07] dark:bg-vca-900 border-y dark:border-white/10 dark:bg-none">
        <div className="container grid gap-10 py-16 lg:grid-cols-[0.8fr_1.2fr]">
          <div>
            <p className="text-gold-600 text-[11px] font-semibold tracking-[0.3em] uppercase">{content.trustEyebrow}</p>
            <h2 className="font-display text-vca-950 mt-3 text-[30px] leading-[1.2] font-medium dark:text-white">
              {content.trustTitle}
            </h2>
            <p className="mt-4 max-w-[380px] text-[14px] leading-[1.75] text-[#5d6680] dark:text-[#b9c5dd]">{content.trustIntro}</p>
          </div>
          <dl className="grid gap-x-10 gap-y-8 sm:grid-cols-2">
            {content.trust
              .map((item, i) => ({ icon: [Eye, ScrollText, ShieldCheck, Truck][i % 4], t: item.title, d: item.body }))
              .map((x, i) => (
                <div key={`${i}-${x.t}`} className="flex gap-4">
                  <span className="border-gold-400/50 text-vca-800 dark:text-gold-300 grid h-10 w-10 shrink-0 place-items-center rounded-full border">
                    <x.icon className="h-[18px] w-[18px]" strokeWidth={1.6} />
                  </span>
                  <div>
                    <dt className="text-vca-950 font-semibold dark:text-white">{x.t}</dt>
                    <dd className="mt-1 text-[14px] leading-[1.7] text-[#5d6680] dark:text-[#b9c5dd]">{x.d}</dd>
                  </div>
                </div>
              ))}
          </dl>
        </div>
      </section>

      {/* ── WALLET CTA ──────────────────────────────────────────────────── */}
      <section className="container py-16">
        <div className="bg-vca-900 relative overflow-hidden rounded-[24px] px-8 py-10 text-white sm:px-12 dark:ring-1 dark:ring-white/10">
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_60%_120%_at_100%_50%,#1f4797_0%,transparent_70%)]" />
          <div className="relative flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
            <div className="flex items-start gap-4">
              <span className="ring-gold-300/40 grid h-12 w-12 shrink-0 place-items-center rounded-full bg-white/10 ring-1">
                <Wallet className="text-gold-300 h-5 w-5" strokeWidth={1.6} />
              </span>
              <div>
                <h2 className="font-display text-[26px] leading-tight font-medium">Một ví cho mọi trải nghiệm ở VCA</h2>
                <p className="mt-1.5 max-w-[520px] text-[14px] leading-relaxed text-[#b9c5dd]">
                  Nạp qua chuyển khoản ngân hàng, dùng để mở túi, mua phụ kiện và thanh toán phí thẩm định. Số dư và lịch sử luôn
                  hiển thị rõ ràng.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-6">
              {xmas && (
                <div aria-hidden className="hidden items-end gap-1 lg:flex">
                  <CandyCane className="h-[64px] w-[30px] -rotate-12" />
                  <GiftBox className="h-[54px] w-[54px]" box="#c81e2c" ribbon="#e2c483" />
                </div>
              )}
              <Button asChild className="text-vca-900 hover:bg-gold-100 h-12 rounded-xl bg-white px-6 text-[14px] font-semibold">
                <Link to="/account/wallet">
                  Nạp ví ngay <ArrowRight className="h-4 w-4" />
                </Link>
              </Button>
            </div>
          </div>
        </div>
      </section>

      {/* ── DIALOGS ─────────────────────────────────────────────────────── */}
      <CardDetailDialog
        card={detail}
        pack={pack}
        open={Boolean(detail)}
        onOpenChange={(v) => !v && setDetail(null)}
        onOpenPack={() => tiers[0] && handleOpen(tiers[0])}
        onShowOdds={() => {
          setDetail(null);
          showOdds();
        }}
        opening={opening != null}
      />

      <PackSpinner
        results={spinning}
        pool={spinPool}
        onDone={() => {
          setResults(spinning);
          setSpinning(null);
        }}
      />

      <Dialog open={Boolean(results)} onOpenChange={(v) => !v && setResults(null)}>
        <DialogContent className="border-gold-300/40 bg-ivory text-vca-950 max-h-[90vh] max-w-[calc(100%-2rem)] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle className="font-display text-[26px] font-semibold">
              {results && results.length > 1 ? `Bạn vừa nhận ${results.length} lá bài` : 'Lá bài của bạn đây'}
            </DialogTitle>
            <DialogDescription className="text-[#6b7286]">
              Đã lưu vào bộ sưu tập. Muốn cầm thẻ thật, bạn tạo đơn giao bất cứ lúc nào.
            </DialogDescription>
          </DialogHeader>
          {best && (
            <div className="bg-vca-950 grid grid-cols-1 items-center gap-6 rounded-2xl p-5 text-white sm:grid-cols-[176px_1fr]">
              <FoilFrame className="vca-reveal mx-auto w-[176px] p-[6px] shadow-[0_0_40px_rgba(226,196,131,0.35)]">
                <CardArt name={best.name} rarity={best.rarity} imageUrl={best.imageUrl} className="h-[230px]" eager />
              </FoilFrame>
              <div>
                <p
                  className="text-[11px] font-semibold tracking-[0.22em] uppercase"
                  style={{ color: RARITY_META[best.rarity]?.color }}
                >
                  {RARITY_META[best.rarity]?.label ?? best.rarity} · tỷ lệ {formatBps(best.rateBps)}
                </p>
                <h3 className="font-display mt-2 text-[28px] leading-tight font-semibold">{best.name}</h3>
                <p className="mt-2 text-[13px] leading-relaxed text-[#b9c5dd]">
                  {results && results.length > 1 ? 'Lá hiếm nhất trong lượt mở này.' : 'Đã nằm trong bộ sưu tập của bạn.'}
                </p>
              </div>
            </div>
          )}
          {results && results.length > 1 && (
            <div className="grid grid-cols-3 gap-3 sm:grid-cols-5">
              {results.map((r, i) => (
                <div key={r.pullId} className="vca-reveal" style={{ animationDelay: `${i * 70}ms` }}>
                  <CardArt name={r.name} rarity={r.rarity} imageUrl={r.imageUrl} className="aspect-[5/7]" eager />
                  <div className="mt-1.5 truncate text-[11px] font-semibold">{r.name}</div>
                  <div className="text-[10px]" style={{ color: RARITY_META[r.rarity]?.color }}>
                    {RARITY_META[r.rarity]?.label}
                  </div>
                </div>
              ))}
            </div>
          )}
          <div className="flex flex-wrap justify-end gap-2">
            <Button asChild variant="outline" className="border-vca-900/20 rounded-xl">
              <Link to="/account/collection">Xem bộ sưu tập</Link>
            </Button>
            <Button
              type="button"
              onClick={() => setResults(null)}
              className="bg-ruby-600 hover:bg-ruby-700 rounded-xl font-semibold text-white"
            >
              Mở tiếp
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
