import { useNavigate } from 'react-router';
import { Package, ShoppingCart } from 'lucide-react';
import { AppTooltip } from '~/components/ui/app-tooltip';
import { Button } from '~/components/ui/button';

export interface ProductCardBadge {
  id: string;
  name: string;
  color: string | null;
}

export interface ProductCardItem {
  id: string;
  name: string;
  slug: string;
  price: number;
  comparePrice?: number | null;
  image?: string | null;
  images?: string[] | null;
  stock?: number;
  sold?: number;
  badges?: string[] | null;
  badgeItems?: ProductCardBadge[];
  hasVariants?: boolean;
  minVariantPrice?: number;
  maxVariantPrice?: number;
}

interface ProductCardProps {
  product: ProductCardItem;
  onAddToCart?: (product: ProductCardItem) => void;
}

export function ProductCard({ product, onAddToCart }: ProductCardProps) {
  const navigate = useNavigate();
  const mainImage = product.images?.[0] || product.image;
  const displayPrice = product.hasVariants && typeof product.minVariantPrice === 'number' ? product.minVariantPrice : product.price;
  const discount =
    product.comparePrice && product.comparePrice > displayPrice
      ? Math.round((1 - displayPrice / product.comparePrice) * 100)
      : null;
  const isOutOfStock = typeof product.stock === 'number' && product.stock <= 0 && !product.hasVariants;
  const targetUrl = `/products/${product.slug || product.id}`;

  const badgesToShow: ProductCardBadge[] =
    product.badgeItems && product.badgeItems.length > 0
      ? product.badgeItems.slice(0, 2)
      : (product.badges ?? []).slice(0, 2).map((name, i) => ({ id: `${i}`, name, color: null }));

  return (
    <article
      onClick={() => navigate(targetUrl)}
      className="group border-line relative flex h-full cursor-pointer flex-col overflow-hidden rounded-2xl border bg-white shadow-sm transition-all duration-300 hover:-translate-y-1 hover:border-[#17397d]/40 hover:shadow-[0_18px_36px_rgba(18,22,29,0.08)] dark:border-white/10 dark:bg-[#171c22] dark:hover:border-[#17397d]/40"
    >
      {/* Image container */}
      <div className="relative flex aspect-[5/6] w-full shrink-0 items-center justify-center overflow-hidden bg-gradient-to-br from-[#fdf8f0] via-[#faf4ea] to-[#f1e6d6] p-5 dark:from-[#1e242d] dark:via-[#171c24] dark:to-[#11151b]">
        {discount && discount > 0 && (
          <span className="absolute top-3 left-3 z-10 rounded-lg bg-[#e11d48] px-2 py-1 text-[11px] font-black tracking-wide text-white shadow-sm">
            -{discount}%
          </span>
        )}
        {badgesToShow.length > 0 && (
          <div className="absolute top-3 right-3 z-10 flex flex-col items-end gap-1">
            {badgesToShow.map((b) => (
              <span
                key={b.id}
                style={{ backgroundColor: b.color || '#17397d' }}
                className="rounded-lg px-2 py-0.5 text-[10px] font-extrabold tracking-wide text-white uppercase shadow-sm"
              >
                {b.name}
              </span>
            ))}
          </div>
        )}
        {mainImage ? (
          <img
            src={mainImage}
            alt={product.name}
            loading="lazy"
            className="max-h-full max-w-full object-contain drop-shadow-[0_12px_20px_rgba(15,12,8,0.18)] transition-transform duration-300 group-hover:scale-105"
          />
        ) : (
          <Package className="h-12 w-12 text-[#b8aa96] opacity-70" />
        )}
      </div>

      {/* Content */}
      <div className="flex flex-1 flex-col justify-between gap-3 p-4">
        <div>
          <h3 className="text-text-main group-hover:text-brand-dark line-clamp-2 text-sm leading-snug font-bold transition-colors dark:text-white dark:group-hover:text-[#f9b24a]">
            {product.name}
          </h3>
          {typeof product.sold === 'number' && product.sold > 0 && (
            <p className="text-muted-foreground mt-1 text-[11px] font-medium">Đã bán {product.sold}</p>
          )}
        </div>

        <div className="flex flex-col gap-2.5">
          <div className="flex flex-wrap items-baseline gap-2">
            <span className="text-brand-dark dark:text-brand-light text-base font-black">
              {displayPrice.toLocaleString('vi-VN')} ₫
            </span>
            {product.comparePrice && product.comparePrice > displayPrice && (
              <span className="text-muted-foreground text-xs line-through">{product.comparePrice.toLocaleString('vi-VN')} ₫</span>
            )}
          </div>

          {onAddToCart && (
            <div onClick={(e) => e.stopPropagation()}>
              {isOutOfStock ? (
                <AppTooltip content="Tạm hết hàng">
                  <span className="block w-full">
                    <Button type="button" variant="outline" size="sm" disabled className="w-full rounded-xl font-bold">
                      <ShoppingCart className="mr-1.5 h-3.5 w-3.5" /> Tạm hết hàng
                    </Button>
                  </span>
                </AppTooltip>
              ) : (
                <Button
                  type="button"
                  size="sm"
                  onClick={() => onAddToCart(product)}
                  className="bg-brand hover:bg-brand-dark w-full cursor-pointer rounded-xl font-bold text-white shadow-sm transition-all"
                >
                  <ShoppingCart className="mr-1.5 h-3.5 w-3.5" /> Thêm vào giỏ
                </Button>
              )}
            </div>
          )}
        </div>
      </div>
    </article>
  );
}
