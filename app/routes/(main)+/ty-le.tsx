import type { Route } from './+types/ty-le';
import type { PublicMysteryPack } from '~/.server/services/mystery.service';
import { useMemo, useState } from 'react';
import { Link, useNavigate, useRevalidator, useSearchParams } from 'react-router';
import { ChevronLeft, ChevronRight, Gift, Loader2, RefreshCw, Search, Sparkles, X } from 'lucide-react';
import { getDb } from '~/.server/db';
import { cached } from '~/.server/isolate-cache';
import { listPublicPacks } from '~/.server/services/mystery.service';
import { CardArt, RarityBadge } from '~/components/mystery/CardArt';
import { CardDetailDialog } from '~/components/mystery/CardDetailDialog';
import { Input } from '~/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '~/components/ui/select';
import { formatRate, RARITIES, RARITY_META } from '~/lib/mystery';
import { cn } from '~/lib/utils';

type Card = PublicMysteryPack['cards'][number];

const PAGE_SIZES = [12, 24, 48, 96] as const;
const DEFAULT_SIZE = 24;

export async function loader({ request, context }: Route.LoaderArgs) {
  const db = getDb(context) as any;
  const wanted = new URL(request.url).searchParams.get('pack');
  // Same data for every visitor: one D1 read per isolate every 10s, however many people browse the list.
  const packs = await cached('odds:packs', 10_000, () => listPublicPacks(db));
  const pack = (wanted && packs.find((p: PublicMysteryPack) => p.slug === wanted || p.id === wanted)) || packs[0] || null;
  return {
    packs: packs.map((p: PublicMysteryPack) => ({ id: p.id, slug: p.slug, name: p.name })),
    pack: pack as PublicMysteryPack | null,
  };
}

export const meta: Route.MetaFunction = ({ data }) => {
  const name = (data as { pack?: { name?: string } } | undefined)?.pack?.name;
  return [
    { title: `${name ? `${name} — ` : ''}Danh sách thẻ & tỷ lệ — VCA TCG` },
    {
      name: 'description',
      content: 'Danh sách đầy đủ các lá trong túi mù VCA, kèm ảnh, số lượng còn lại và tỷ lệ xuất hiện của từng lá.',
    },
  ];
};

/** Pack picker → Card list, filters live in the URL so refresh / share keeps them. */
export default function OddsPage({ loaderData }: Route.ComponentProps) {
  const { packs, pack } = loaderData as unknown as {
    packs: { id: string; slug: string | null; name: string }[];
    pack: PublicMysteryPack | null;
  };
  const [params, setParams] = useSearchParams();
  const revalidator = useRevalidator();
  const navigate = useNavigate();
  const [detail, setDetail] = useState<Card | null>(null);

  const q = params.get('q') ?? '';
  const rarity = params.get('rarity');
  const size = PAGE_SIZES.includes(Number(params.get('size')) as never) ? Number(params.get('size')) : DEFAULT_SIZE;
  const cards = pack?.cards ?? [];

  const update = (patch: Record<string, string | null>, resetPage = true) =>
    setParams(
      (p) => {
        for (const [k, v] of Object.entries(patch)) {
          if (v == null || v === '') p.delete(k);
          else p.set(k, v);
        }
        if (resetPage) p.delete('page');
        return p;
      },
      { replace: true, preventScrollReset: true },
    );

  const tiers = useMemo(
    () =>
      RARITIES.map((r) => {
        const list = cards.filter((c) => c.rarity === r);
        return { rarity: r, count: list.length, pct: list.filter((c) => c.drawable).reduce((s, c) => s + c.ratePct, 0) };
      }),
    [cards],
  );

  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase();
    return cards
      .filter((c) => !rarity || c.rarity === rarity)
      .filter((c) => !term || c.name.toLowerCase().includes(term) || (c.description ?? '').toLowerCase().includes(term))
      .slice()
      .sort(
        (a, b) =>
          RARITIES.indexOf(a.rarity as never) - RARITIES.indexOf(b.rarity as never) ||
          Number(b.drawable) - Number(a.drawable) ||
          a.ratePct - b.ratePct,
      );
  }, [cards, q, rarity]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / size));
  const page = Math.min(pageCount, Math.max(1, Number(params.get('page')) || 1));
  const shown = filtered.slice((page - 1) * size, page * size);
  const from = filtered.length ? (page - 1) * size + 1 : 0;
  const to = Math.min(filtered.length, page * size);

  const goPage = (n: number) => {
    update({ page: n > 1 ? String(n) : null }, false);
    document.getElementById('card-list')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  // Opening happens on the home page (wallet, spin animation, results). Never auto-charge from a link.
  const goSpin = () => navigate('/#mo-tui');
  const refreshing = revalidator.state === 'loading';

  if (!pack) {
    return (
      <section className="bg-vca-950 min-h-[60vh] px-4 py-20 text-center text-white">
        <Gift className="text-gold-300 mx-auto h-10 w-10" strokeWidth={1.5} />
        <h1 className="font-display mt-4 text-[32px] font-semibold">Chưa có túi nào đang mở bán</h1>
        <p className="mt-2 text-white/70">Danh sách thẻ & tỷ lệ sẽ hiện khi VCA mở bán đợt mới.</p>
        <Link to="/" className="text-gold-300 mt-6 inline-block font-semibold underline-offset-4 hover:underline">
          Về trang chủ
        </Link>
      </section>
    );
  }

  return (
    <section className="bg-vca-950 relative overflow-hidden text-white">
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_20%_0%,#17397d_0%,transparent_55%)]" aria-hidden />
      <div className="vca-stars absolute inset-0 opacity-20" aria-hidden />

      <div className="relative mx-auto max-w-[1320px] px-4 py-10 sm:px-6 lg:py-14">
        {/* ── Heading ── */}
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-gold-300 flex items-center gap-2 text-[12px] font-semibold tracking-[0.22em] uppercase">
              <Sparkles className="h-3.5 w-3.5" /> Card pool
            </p>
            <h1 className="font-display mt-2 text-[30px] leading-tight font-semibold sm:text-[38px]">Danh sách thẻ & tỷ lệ</h1>
            <p className="mt-1.5 text-[14px] text-white/65">{pack.name}</p>
          </div>
          <button
            type="button"
            onClick={goSpin}
            disabled={!pack.openable}
            className="bg-ruby-600 hover:bg-ruby-500 rounded-xl px-5 py-3 text-[14px] font-bold shadow-[0_10px_30px_-10px_rgba(212,39,53,0.8)] transition-colors disabled:cursor-not-allowed disabled:opacity-50"
          >
            {pack.openable ? `Quay ${pack.name}` : 'Túi đang tạm ngưng'}
          </button>
        </div>

        {/* ── Pack + search ── */}
        <div className="mt-7 grid gap-3 sm:grid-cols-[260px_minmax(0,1fr)]">
          <div>
            <label className="mb-1.5 block text-[13px] font-semibold text-white/80" htmlFor="odds-pack">
              Túi mù
            </label>
            <Select
              value={pack.slug ?? pack.id}
              onValueChange={(v) => setParams(new URLSearchParams({ pack: v }), { preventScrollReset: true })}
            >
              <SelectTrigger id="odds-pack" className="h-11 w-full rounded-xl border-white/15 bg-white/[0.06] text-white">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {packs.map((p) => (
                  <SelectItem key={p.id} value={p.slug ?? p.id}>
                    {p.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <label className="mb-1.5 block text-[13px] font-semibold text-white/80" htmlFor="odds-search">
              Tìm thẻ
            </label>
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-white/45" />
              <Input
                id="odds-search"
                key={pack.id}
                defaultValue={q}
                placeholder="Tên thẻ hoặc mã bộ…"
                onChange={(e) => update({ q: e.target.value })}
                className="h-11 rounded-xl border-white/15 bg-white/[0.06] pl-10 text-white placeholder:text-white/40"
              />
            </div>
          </div>
        </div>

        {/* ── Stats + rarity filter ── */}
        <div className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-[1.25fr_1.25fr_repeat(5,minmax(0,1fr))]">
          <div className="bg-ruby-700/90 rounded-2xl border border-white/10 p-4">
            <p className="text-[12px] font-semibold tracking-[0.12em] text-white/80 uppercase">Tổng loại thẻ</p>
            <p className="font-display mt-2 text-[34px] leading-none font-semibold tabular-nums">{cards.length}</p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-[#14532d]/90 p-4">
            <p className="text-[12px] font-semibold tracking-[0.12em] text-white/80 uppercase">Lượt còn lại</p>
            <p className="font-display mt-2 text-[34px] leading-none font-semibold tabular-nums">
              {pack.remainingStock.toLocaleString('vi-VN')}
              <span className="ml-1 text-[14px] font-normal text-white/60">/{pack.totalStock.toLocaleString('vi-VN')}</span>
            </p>
          </div>
          <div className="col-span-2 grid grid-cols-5 gap-1.5 sm:gap-3 lg:contents">
            {tiers.map((t) => {
              const meta = RARITY_META[t.rarity];
              const active = rarity === t.rarity;
              return (
                <button
                  key={t.rarity}
                  type="button"
                  aria-pressed={active}
                  onClick={() => update({ rarity: active ? null : t.rarity })}
                  className={cn(
                    'rounded-xl border bg-white/[0.04] px-1 py-2.5 text-center transition-colors hover:bg-white/[0.08] sm:rounded-2xl sm:p-4',
                    active ? 'border-white/60 bg-white/[0.1]' : 'border-white/10',
                  )}
                  style={{ borderTopColor: meta.color, borderTopWidth: 3 }}
                >
                  <p className="truncate text-[10.5px] font-semibold sm:text-[13px]" style={{ color: meta.color }}>
                    {meta.label}
                  </p>
                  <p className="font-display mt-1 text-[14px] leading-none font-semibold tabular-nums sm:mt-1.5 sm:text-[22px]">
                    {formatRate(t.pct)}
                  </p>
                  <p className="mt-1 text-[10px] text-white/50 sm:text-[11px]">{t.count} thẻ</p>
                </button>
              );
            })}
          </div>
        </div>
        <p className="mt-3 text-[13px] text-white/60">
          Tỷ lệ của lượt quay kế tiếp, tính theo số thẻ còn trong túi. Lá hết bản rời khỏi vòng quay và tỷ lệ các lá còn lại được
          cập nhật ngay. Bấm một độ hiếm để lọc.
        </p>

        {/* ── Toolbar ── */}
        <div id="card-list" className="mt-6 flex scroll-mt-24 flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => goPage(page - 1)}
            disabled={page <= 1}
            className="flex h-10 items-center gap-1 rounded-full border border-white/15 px-4 text-[13px] font-semibold hover:bg-white/10 disabled:opacity-40"
          >
            <ChevronLeft className="h-4 w-4" /> Trước
          </button>
          <span className="px-1 text-[13.5px] text-white/80 tabular-nums" aria-live="polite">
            Trang {page}/{pageCount} · {from}–{to} trên {filtered.length} thẻ
          </span>
          <button
            type="button"
            onClick={() => goPage(page + 1)}
            disabled={page >= pageCount}
            className="flex h-10 items-center gap-1 rounded-full border border-white/15 px-4 text-[13px] font-semibold hover:bg-white/10 disabled:opacity-40"
          >
            Sau <ChevronRight className="h-4 w-4" />
          </button>
          <Select value={String(size)} onValueChange={(v) => update({ size: v === String(DEFAULT_SIZE) ? null : v })}>
            <SelectTrigger
              aria-label="Số thẻ mỗi trang"
              className="h-10 w-auto rounded-full border-white/15 bg-transparent px-4 text-[13px] font-semibold text-white"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {PAGE_SIZES.map((n) => (
                <SelectItem key={n} value={String(n)}>
                  {n} thẻ / trang
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <button
            type="button"
            onClick={() => revalidator.revalidate()}
            disabled={refreshing}
            className="flex h-10 items-center gap-1.5 rounded-full border border-white/15 px-4 text-[13px] font-semibold hover:bg-white/10 disabled:opacity-60"
          >
            {refreshing ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />} Làm mới danh sách
          </button>
          {(q || rarity) && (
            <button
              type="button"
              onClick={() => setParams(new URLSearchParams(pack.slug ? { pack: pack.slug } : {}), { replace: true })}
              className="flex h-10 items-center gap-1 rounded-full px-3 text-[13px] font-semibold text-white/70 hover:text-white"
            >
              <X className="h-4 w-4" /> Bỏ lọc
            </button>
          )}
        </div>

        {/* ── Grid ── */}
        {shown.length === 0 ? (
          <div className="mt-8 rounded-2xl border border-dashed border-white/15 px-6 py-14 text-center">
            <p className="font-semibold">Không có thẻ nào khớp</p>
            <p className="mt-1 text-[13px] text-white/60">Thử từ khoá khác hoặc bỏ lọc độ hiếm.</p>
          </div>
        ) : (
          <ul className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4 xl:grid-cols-6">
            {shown.map((c) => {
              const meta = RARITY_META[c.rarity];
              return (
                <li key={c.id}>
                  <button
                    type="button"
                    onClick={() => setDetail(c)}
                    className={cn(
                      'group flex h-full w-full flex-col rounded-2xl border-2 bg-[#0b1a38] p-3 text-left transition-transform hover:-translate-y-1 focus-visible:-translate-y-1',
                      !c.drawable && 'opacity-55',
                    )}
                    style={{ borderColor: `${meta.color}b3`, boxShadow: `0 12px 30px -18px ${meta.color}` }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <RarityBadge rarity={c.rarity} className="bg-black/30" />
                      <span className="text-[12px] font-bold tabular-nums" style={{ color: meta.color }}>
                        {c.drawable ? formatRate(c.ratePct) : 'Hết'}
                      </span>
                    </div>
                    <CardArt
                      name={c.name}
                      rarity={c.rarity}
                      imageUrl={c.imageUrl}
                      small
                      className="mx-auto mt-3 aspect-[63/88] w-full max-w-[170px] shadow-lg transition-transform group-hover:scale-[1.02]"
                    />
                    <p className="mt-3 line-clamp-2 text-[14px] leading-snug font-bold">{c.name}</p>
                    {c.description && <p className="mt-1 line-clamp-2 text-[11.5px] leading-snug text-white/55">{c.description}</p>}
                    <p className="mt-auto border-t border-white/10 pt-2 text-[12px] text-white/70 tabular-nums">
                      {c.quantity == null
                        ? 'Không giới hạn'
                        : `Còn ${(c.remainingQuantity ?? 0).toLocaleString('vi-VN')} / ${c.quantity.toLocaleString('vi-VN')}`}
                    </p>
                  </button>
                </li>
              );
            })}
          </ul>
        )}

        {pageCount > 1 && (
          <div className="mt-6 flex items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => goPage(page - 1)}
              disabled={page <= 1}
              className="flex h-10 items-center gap-1 rounded-full border border-white/15 px-4 text-[13px] font-semibold hover:bg-white/10 disabled:opacity-40"
            >
              <ChevronLeft className="h-4 w-4" /> Trước
            </button>
            <span className="text-[13px] text-white/70 tabular-nums">
              {page}/{pageCount}
            </span>
            <button
              type="button"
              onClick={() => goPage(page + 1)}
              disabled={page >= pageCount}
              className="flex h-10 items-center gap-1 rounded-full border border-white/15 px-4 text-[13px] font-semibold hover:bg-white/10 disabled:opacity-40"
            >
              Sau <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        )}
      </div>

      <CardDetailDialog
        card={detail}
        pack={pack}
        open={Boolean(detail)}
        onOpenChange={(v) => !v && setDetail(null)}
        onOpenPack={goSpin}
        opening={false}
      />
    </section>
  );
}
