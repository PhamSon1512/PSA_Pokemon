import type { CSSProperties, PointerEvent } from 'react';
import type { Route } from './+types/ty-le';
import type { PublicMysteryPack } from '~/.server/services/mystery.service';
import { useMemo, useState } from 'react';
import { Link, useNavigate, useRevalidator, useSearchParams } from 'react-router';
import {
  ArrowLeft,
  Check,
  ChevronLeft,
  ChevronRight,
  Gift,
  Layers,
  Loader2,
  RefreshCw,
  Search,
  Sparkles,
  Ticket,
  X,
} from 'lucide-react';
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

/** Pointer tilt for the 3D tiles: writes --rx/--ry on the tile, CSS does the rest. */
const tilt = {
  onPointerMove(e: PointerEvent<HTMLElement>) {
    if (e.pointerType !== 'mouse') return;
    const el = e.currentTarget;
    const r = el.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width - 0.5;
    const y = (e.clientY - r.top) / r.height - 0.5;
    el.style.setProperty('--ry', `${(x * 14).toFixed(2)}deg`);
    el.style.setProperty('--rx', `${(-y * 14).toFixed(2)}deg`);
  },
  onPointerLeave(e: PointerEvent<HTMLElement>) {
    e.currentTarget.style.removeProperty('--rx');
    e.currentTarget.style.removeProperty('--ry');
  },
};

/** Faceted gem in the rarity colour. */
function RarityGem({ color }: { color: string }) {
  return (
    <svg viewBox="0 0 32 32" className="tile3d-gem h-6 w-6 sm:h-8 sm:w-8" aria-hidden>
      <path d="M9 4h14l7 8-14 17L2 12z" fill={color} />
      <path d="M2 12h28L16 29z" fill="black" fillOpacity="0.28" />
      <path d="M9 4l3 8h8l3-8z" fill="white" fillOpacity="0.35" />
      <path d="M12 12l4 17 4-17z" fill="white" fillOpacity="0.18" />
      <path d="M9 4h14l7 8-14 17L2 12z" fill="none" stroke="white" strokeOpacity="0.55" strokeWidth="1" strokeLinejoin="round" />
    </svg>
  );
}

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
            <Link
              to="/"
              className="mb-4 inline-flex items-center gap-1.5 text-[13px] font-semibold text-white/70 transition-colors hover:text-white"
            >
              <ArrowLeft className="h-4 w-4" /> Về túi mù
            </Link>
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

        {/* ── Stats + rarity filter (3D tiles; the selected rarity glows, the others dim) ── */}
        <div
          className={cn(
            'mt-6 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-[1.3fr_1.3fr_repeat(5,minmax(0,1fr))]',
            rarity && 'tiles-filtering',
          )}
        >
          <div className="tile3d rounded-2xl p-4 sm:p-5" style={{ '--c': '#e5484d' } as CSSProperties} {...tilt}>
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11.5px] font-semibold tracking-[0.14em] text-white/80 uppercase">Tổng loại thẻ</p>
              <span className="tile3d-gem grid h-9 w-9 place-items-center rounded-xl bg-[linear-gradient(145deg,#ff7a80,#b8192a)] shadow-[inset_0_1px_0_rgba(255,255,255,0.4),0_4px_0_#6b0d18]">
                <Layers className="h-[18px] w-[18px]" strokeWidth={2} />
              </span>
            </div>
            <p className="font-display mt-2 text-[38px] leading-none font-semibold tabular-nums drop-shadow-[0_3px_0_rgba(0,0,0,0.35)]">
              {cards.length}
            </p>
            <p className="mt-1.5 text-[12px] text-white/60">lá trong túi này</p>
          </div>
          <div className="tile3d rounded-2xl p-4 sm:p-5" style={{ '--c': '#22b573' } as CSSProperties} {...tilt}>
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11.5px] font-semibold tracking-[0.14em] text-white/80 uppercase">Lượt còn lại</p>
              <span className="tile3d-gem grid h-9 w-9 place-items-center rounded-xl bg-[linear-gradient(145deg,#5be3a3,#15804f)] shadow-[inset_0_1px_0_rgba(255,255,255,0.4),0_4px_0_#0b4a2d]">
                <Ticket className="h-[18px] w-[18px]" strokeWidth={2} />
              </span>
            </div>
            <p className="font-display mt-2 text-[38px] leading-none font-semibold tabular-nums drop-shadow-[0_3px_0_rgba(0,0,0,0.35)]">
              {pack.remainingStock.toLocaleString('vi-VN')}
              <span className="ml-1 font-sans text-[14px] font-medium text-white/55">
                / {pack.totalStock.toLocaleString('vi-VN')}
              </span>
            </p>
            <div
              className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-black/35"
              role="progressbar"
              aria-label="Lượt còn lại trong túi"
              aria-valuemin={0}
              aria-valuemax={pack.totalStock}
              aria-valuenow={pack.remainingStock}
            >
              <div
                className="h-full rounded-full bg-[linear-gradient(90deg,#15804f,#5be3a3)] shadow-[0_0_10px_#22b573]"
                style={{ width: `${pack.totalStock ? Math.min(100, (pack.remainingStock / pack.totalStock) * 100) : 0}%` }}
              />
            </div>
          </div>
          <div className="col-span-2 grid grid-cols-5 gap-2 sm:gap-3 lg:contents" role="group" aria-label="Lọc theo độ hiếm">
            {tiers.map((t) => {
              const meta = RARITY_META[t.rarity];
              const active = rarity === t.rarity;
              return (
                <button
                  key={t.rarity}
                  type="button"
                  aria-pressed={active}
                  aria-label={`${meta.label}: ${formatRate(t.pct)}, ${t.count} thẻ${active ? ', đang lọc' : ''}`}
                  onClick={() => update({ rarity: active ? null : t.rarity })}
                  className="tile3d flex flex-col items-center rounded-xl px-1 pt-3 pb-2.5 text-center sm:rounded-2xl sm:px-3 sm:pt-4 sm:pb-4"
                  style={{ '--c': meta.color } as CSSProperties}
                  {...tilt}
                >
                  {active && (
                    <span
                      className="absolute top-1.5 right-1.5 z-[2] grid h-5 w-5 place-items-center rounded-full text-white shadow-md sm:top-2 sm:right-2"
                      style={{ background: meta.color }}
                      aria-hidden
                    >
                      <Check className="h-3 w-3" strokeWidth={3} />
                    </span>
                  )}
                  <RarityGem color={meta.color} />
                  <p
                    className="mt-1.5 max-w-full truncate text-[10.5px] font-bold tracking-wide sm:mt-2 sm:text-[13px]"
                    style={{ color: meta.color }}
                  >
                    {meta.label}
                  </p>
                  <p className="font-display mt-1 text-[14px] leading-none font-semibold tabular-nums drop-shadow-[0_2px_0_rgba(0,0,0,0.35)] sm:text-[24px]">
                    {formatRate(t.pct)}
                  </p>
                  <p className="mt-1 text-[10px] text-white/55 sm:text-[11.5px]">{t.count} thẻ</p>
                </button>
              );
            })}
          </div>
        </div>
        <p className="mt-3 text-[13px] text-white/60">
          Tỷ lệ của lượt quay kế tiếp, tính theo số thẻ còn trong túi. Lá hết bản rời khỏi vòng quay và tỷ lệ các lá còn lại được
          cập nhật ngay. Bấm một độ hiếm để lọc, bấm lại để bỏ lọc.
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
