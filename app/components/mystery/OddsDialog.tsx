import type { PublicMysteryPack } from '~/.server/services/mystery.service';
import { useMemo, useState } from 'react';
import { ChevronRight, Loader2, Sparkles } from 'lucide-react';
import { Button } from '~/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '~/components/ui/dialog';
import { formatRate, RARITIES, RARITY_META } from '~/lib/mystery';
import { cn } from '~/lib/utils';
import { formatVnd } from '~/lib/wallet';
import { CardArt, RarityBadge } from './CardArt';

type Card = PublicMysteryPack['cards'][number];

export function OddsDialog({
  pack,
  open,
  onOpenChange,
  onSelectCard,
  onOpenPack,
  opening,
}: {
  pack: PublicMysteryPack | null;
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onSelectCard: (c: Card) => void;
  onOpenPack: () => void;
  opening: boolean;
}) {
  const [filter, setFilter] = useState<string | null>(null);
  const cards = pack?.cards ?? [];

  // Rarest first: that's what people open the list to check.
  const tiers = useMemo(
    () =>
      [...RARITIES]
        .reverse()
        .map((r) => {
          const list = cards.filter((c) => c.rarity === r);
          return { rarity: r, count: list.length, pct: list.filter((c) => c.drawable).reduce((s, c) => s + c.ratePct, 0) };
        })
        .filter((t) => t.count > 0),
    [cards],
  );
  const rows = useMemo(
    () =>
      cards
        .filter((c) => !filter || c.rarity === filter)
        .slice()
        .sort((a, b) => Number(b.drawable) - Number(a.drawable) || a.ratePct - b.ratePct),
    [cards, filter],
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="bg-ivory flex max-h-[90vh] max-w-[calc(100%-2rem)] flex-col gap-0 overflow-hidden border-0 p-0 sm:max-w-[760px] sm:rounded-[22px]">
        <div className="border-vca-900/10 border-b px-6 pt-6 pb-5 sm:px-7">
          <p className="text-gold-600 text-[11px] font-semibold tracking-[0.22em] uppercase">{pack?.name}</p>
          <DialogTitle className="font-display text-vca-950 mt-1.5 text-[26px] leading-tight font-semibold">
            Danh sách thẻ & tỷ lệ
          </DialogTitle>
          <DialogDescription className="mt-1.5 text-[13px] leading-relaxed text-[#5d6680]">
            Tỷ lệ của mỗi lá = trọng số của lá đó ÷ tổng trọng số các lá còn trong túi. Lá nào hết bản sẽ rời khỏi vòng quay và tỷ
            lệ được cập nhật ngay.
          </DialogDescription>

          <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="Lọc theo độ hiếm">
            <button
              type="button"
              aria-pressed={!filter}
              onClick={() => setFilter(null)}
              className={cn(
                'rounded-full border px-3 py-1.5 text-[12px] font-semibold transition',
                !filter
                  ? 'border-vca-900 bg-vca-900 text-white'
                  : 'border-vca-900/15 text-vca-900 hover:border-vca-900/40 bg-white',
              )}
            >
              Tất cả · {cards.length}
            </button>
            {tiers.map((t) => (
              <button
                key={t.rarity}
                type="button"
                aria-pressed={filter === t.rarity}
                onClick={() => setFilter(filter === t.rarity ? null : t.rarity)}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[12px] font-semibold transition',
                  filter === t.rarity
                    ? 'border-vca-900 bg-vca-900 text-white'
                    : 'border-vca-900/15 text-vca-900 hover:border-vca-900/40 bg-white',
                )}
              >
                <i className="h-2 w-2 rounded-full" style={{ background: RARITY_META[t.rarity]?.color }} />
                {RARITY_META[t.rarity]?.label} · <span className="tabular-nums">{formatRate(t.pct)}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="border-vca-900/10 hidden grid-cols-[minmax(0,1fr)_150px_76px] gap-4 border-b bg-white/60 px-7 py-2.5 text-[11px] font-semibold tracking-[0.12em] text-[#7a8196] uppercase sm:grid">
          <span>Lá bài</span>
          <span>Còn trong túi</span>
          <span className="text-right">Tỷ lệ</span>
        </div>

        <ul className="min-h-0 flex-1 overflow-y-auto">
          {rows.map((c) => {
            const limited = c.remainingQuantity != null && c.quantity;
            const left = limited ? Math.max(0, Math.min(100, (c.remainingQuantity! / c.quantity!) * 100)) : 100;
            return (
              <li key={c.id} className="border-vca-900/[0.06] border-b last:border-0">
                <button
                  type="button"
                  onClick={() => onSelectCard(c)}
                  className={cn(
                    'grid w-full grid-cols-[minmax(0,1fr)_64px] items-center gap-4 px-6 py-3 text-left transition-colors hover:bg-white sm:grid-cols-[minmax(0,1fr)_150px_76px] sm:px-7',
                    !c.drawable && 'opacity-50',
                  )}
                >
                  <span className="flex min-w-0 items-center gap-3">
                    <CardArt
                      name={c.name}
                      rarity={c.rarity}
                      imageUrl={c.imageUrl}
                      className="h-[56px] w-[40px] shrink-0 rounded-[5px]"
                      small
                    />
                    <span className="min-w-0">
                      <span className="text-vca-950 block truncate text-[14px] font-semibold">{c.name}</span>
                      <span className="mt-1 flex flex-wrap items-center gap-2">
                        <RarityBadge rarity={c.rarity} className="px-1.5 text-[10.5px]" />
                        <span className="text-[11.5px] text-[#8b8f9c] sm:hidden">
                          {limited ? `Còn ${c.remainingQuantity}/${c.quantity}` : 'Không giới hạn'}
                        </span>
                      </span>
                    </span>
                  </span>
                  <span className="hidden sm:block">
                    {limited ? (
                      <>
                        <span className="text-vca-950 text-[12.5px] font-medium tabular-nums">
                          {c.remainingQuantity!.toLocaleString('vi-VN')} / {c.quantity!.toLocaleString('vi-VN')} bản
                        </span>
                        <span className="bg-vca-900/10 mt-1.5 block h-1 overflow-hidden rounded-full">
                          <span className="bg-gold-500 block h-full rounded-full" style={{ width: `${left}%` }} />
                        </span>
                      </>
                    ) : (
                      <span className="text-[12.5px] text-[#8b8f9c]">Không giới hạn</span>
                    )}
                  </span>
                  <span className="text-vca-950 flex items-center justify-end gap-1 text-[14px] font-bold tabular-nums">
                    {c.drawable ? formatRate(c.ratePct) : 'Hết'}
                    <ChevronRight className="hidden h-4 w-4 text-[#b6bccb] sm:block" />
                  </span>
                </button>
              </li>
            );
          })}
        </ul>

        <div className="border-vca-900/10 flex flex-col gap-3 border-t bg-white px-6 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-7">
          <p className="text-[12px] leading-relaxed text-[#7a8196]">
            Mỗi lượt mở được lưu kèm tỷ lệ tại thời điểm quay để bạn đối chiếu.
          </p>
          <Button
            type="button"
            disabled={!pack?.openable || opening}
            onClick={onOpenPack}
            className="bg-ruby-600 hover:bg-ruby-700 h-11 shrink-0 rounded-xl px-5 text-[14px] font-semibold text-white"
          >
            {opening ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" strokeWidth={1.75} />}
            {pack ? `Mở túi · ${formatVnd(pack.price)}` : 'Chưa mở bán'}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
