import type { PointerEvent as ReactPointerEvent } from 'react';
import type { PublicMysteryPack } from '~/.server/services/mystery.service';
import { useRef, useState } from 'react';
import { ListOrdered, Loader2, Sparkles } from 'lucide-react';
import { Button } from '~/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '~/components/ui/dialog';
import { formatRate } from '~/lib/mystery';
import { formatVnd } from '~/lib/wallet';
import { CardArt, oneIn, RarityBadge } from './CardArt';

type Card = PublicMysteryPack['cards'][number];

/** Card face that tilts toward the pointer with a moving glare — feels like holding the slab. */
function TiltCard({ card }: { card: Card }) {
  const ref = useRef<HTMLDivElement>(null);
  const [t, setT] = useState({ rx: 0, ry: 0, gx: 50, gy: 30, on: false });
  const onMove = (e: ReactPointerEvent) => {
    const r = ref.current?.getBoundingClientRect();
    if (!r) return;
    const px = (e.clientX - r.left) / r.width;
    const py = (e.clientY - r.top) / r.height;
    setT({ rx: (0.5 - py) * 14, ry: (px - 0.5) * 18, gx: px * 100, gy: py * 100, on: true });
  };
  return (
    <div className="[perspective:1100px]">
      <div
        ref={ref}
        onPointerMove={onMove}
        onPointerLeave={() => setT({ rx: 0, ry: 0, gx: 50, gy: 30, on: false })}
        className="relative mx-auto w-[260px] rounded-[16px] bg-[linear-gradient(140deg,#e2c483,#fff3cf_40%,#b98f44_75%,#eedcb0)] p-[7px] shadow-[0_30px_60px_-20px_rgba(8,21,48,0.7)] transition-transform duration-150 ease-out sm:w-[290px]"
        style={{ transform: `rotateX(${t.rx}deg) rotateY(${t.ry}deg)` }}
      >
        <CardArt
          name={card.name}
          rarity={card.rarity}
          imageUrl={card.imageUrl}
          className="aspect-[5/7] w-full rounded-[11px]"
          eager
        />
        <div
          aria-hidden
          className="pointer-events-none absolute inset-[7px] rounded-[11px] mix-blend-soft-light transition-opacity duration-200"
          style={{
            opacity: t.on ? 1 : 0.35,
            background: `radial-gradient(circle at ${t.gx}% ${t.gy}%, rgba(255,255,255,0.75), rgba(255,255,255,0) 55%)`,
          }}
        />
      </div>
    </div>
  );
}

export function CardDetailDialog({
  card,
  pack,
  open,
  onOpenChange,
  onOpenPack,
  onShowOdds,
  opening,
}: {
  card: Card | null;
  pack: PublicMysteryPack | null;
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onOpenPack: () => void;
  /** Omitted on the odds page itself. */
  onShowOdds?: () => void;
  opening: boolean;
}) {
  if (!card) return null;
  const n = card.drawable ? oneIn(card.ratePct) : null;
  const limited = card.remainingQuantity != null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="bg-ivory dark:bg-ivory max-h-[92vh] max-w-[calc(100%-2rem)] gap-0 overflow-y-auto border-0 p-0 sm:max-w-[820px] sm:rounded-[22px]">
        <div className="grid md:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
          <div className="bg-vca-950 relative flex items-center justify-center overflow-hidden px-6 py-10 md:rounded-l-[22px]">
            <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_40%,#1f4797_0%,transparent_65%)]" />
            <div className="vca-stars absolute inset-0 opacity-25" />
            <div className="relative">
              <TiltCard card={card} />
            </div>
          </div>

          <div className="flex flex-col p-6 sm:p-8">
            <div className="flex flex-wrap items-center gap-2">
              <RarityBadge rarity={card.rarity} />
              {pack && <span className="text-[12px] text-[#7a8196]">trong {pack.name}</span>}
            </div>
            <DialogTitle className="font-display text-vca-950 mt-3 text-[28px] leading-tight font-semibold">
              {card.name}
            </DialogTitle>
            <DialogDescription className="mt-2 text-[14px] leading-relaxed text-[#5d6680]">
              {card.description ||
                'Lá bài nằm trong túi đang mở bán. Trúng là vào thẳng bộ sưu tập của bạn, đặt giao thẻ thật bất cứ lúc nào.'}
            </DialogDescription>

            <dl className="bg-vca-900/10 mt-6 grid grid-cols-2 gap-px overflow-hidden rounded-2xl">
              <div className="bg-white p-4">
                <dt className="text-[11px] font-semibold tracking-[0.14em] text-[#8a7a58] uppercase">Tỷ lệ ra</dt>
                <dd className="text-vca-950 mt-1 text-[24px] leading-none font-bold tabular-nums">
                  {card.drawable ? formatRate(card.ratePct) : 'Đã hết'}
                </dd>
                {n && <p className="mt-1.5 text-[12px] text-[#7a8196]">Trung bình 1 trong ~{n.toLocaleString('vi-VN')} lượt</p>}
              </div>
              <div className="bg-white p-4">
                <dt className="text-[11px] font-semibold tracking-[0.14em] text-[#8a7a58] uppercase">Còn trong túi</dt>
                <dd className="text-vca-950 mt-1 text-[24px] leading-none font-bold tabular-nums">
                  {limited ? (
                    <>
                      {card.remainingQuantity!.toLocaleString('vi-VN')}
                      <span className="ml-1 text-sm font-medium text-[#8b8f9c]">
                        / {card.quantity?.toLocaleString('vi-VN')} bản
                      </span>
                    </>
                  ) : (
                    <span className="text-[18px]">Không giới hạn</span>
                  )}
                </dd>
                {limited && card.remainingQuantity! > 0 && card.remainingQuantity! <= 5 && (
                  <p className="text-ruby-600 mt-1.5 text-[12px] font-medium">Chỉ còn rất ít bản</p>
                )}
              </div>
              {card.estimatedValue ? (
                <div className="col-span-2 bg-white p-4">
                  <dt className="text-[11px] font-semibold tracking-[0.14em] text-[#8a7a58] uppercase">Giá tham khảo thị trường</dt>
                  <dd className="text-vca-950 mt-1 text-[20px] font-bold tabular-nums">{formatVnd(card.estimatedValue)}</dd>
                </div>
              ) : null}
            </dl>

            <div className="mt-auto pt-7">
              <Button
                type="button"
                disabled={!pack?.openable || opening}
                onClick={onOpenPack}
                className="h-[52px] w-full rounded-xl bg-[linear-gradient(180deg,#d42735,#a3172a)] text-[15px] font-semibold text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.25),inset_0_0_0_1px_rgba(226,196,131,0.45),0_14px_26px_-12px_rgba(184,25,42,0.85)] hover:brightness-110"
              >
                {opening ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" strokeWidth={1.75} />}
                {pack ? `Thử vận may · ${formatVnd(pack.price)}/túi` : 'Chưa mở bán'}
              </Button>
              {onShowOdds && (
                <Button
                  type="button"
                  variant="ghost"
                  onClick={onShowOdds}
                  className="text-vca-700 hover:bg-vca-50 mt-2 w-full text-[13px] font-semibold"
                >
                  <ListOrdered className="h-4 w-4" strokeWidth={1.75} /> Xem tỷ lệ tất cả các lá
                </Button>
              )}
              <p className="mt-2 text-center text-[11.5px] text-[#8b8f9c]">Kết quả quay ngẫu nhiên theo đúng tỷ lệ công bố.</p>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
