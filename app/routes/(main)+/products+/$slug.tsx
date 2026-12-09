import type { Route } from './+types/$slug';
import { useState } from 'react';
import { Link, redirect, useNavigate } from 'react-router';
import { CheckCircle2, ChevronRight, Package, ShieldCheck, ShoppingCart, Sparkles, Truck } from 'lucide-react';
import { toast } from 'sonner';
import { getDb } from '~/.server/db';
import { requireFeature } from '~/.server/features';
import { getProductById, getProductBySlug, getRelatedProducts } from '~/.server/services/product.service';
import { ProductCard } from '~/components/store/ProductCard';
import { AppTooltip } from '~/components/ui/app-tooltip';
import { Button } from '~/components/ui/button';
import { Carousel, CarouselContent, CarouselItem, CarouselNext, CarouselPrevious } from '~/components/ui/carousel';
import { ImageGallery } from '~/components/ui/image-gallery';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '~/components/ui/tabs';
import { sanitizeHtml } from '~/lib/sanitize';
import { addToCart, store } from '~/lib/store';

export async function loader({ context, params }: Route.LoaderArgs) {
  await requireFeature(context, 'shop');
  const db = getDb(context);
  const slugParam = params.slug;

  let product = await getProductBySlug(db, slugParam, true);
  if (!product) {
    const byId = await getProductById(db, slugParam);
    if (byId && byId.status === 'ACTIVE' && byId.slug) {
      throw redirect(`/products/${byId.slug}`, { status: 301 });
    }
    throw new Response('Không tìm thấy sản phẩm', { status: 404 });
  }

  const related = product.categoryId ? await getRelatedProducts(db, product.categoryId, product.slug, 6) : [];

  // Sanitized on the server so the xss library stays out of the client bundle.
  return {
    product: { ...product, description: product.description ? sanitizeHtml(product.description) : product.description },
    related,
  };
}

export const meta: Route.MetaFunction = ({ data }: any) => {
  const product = data?.product;
  if (!product) return [{ title: 'Sản phẩm — VCA TCG' }];
  const cleanDesc = (product.seoDescription || product.description || '')
    .replace(/<[^>]*>/g, '')
    .trim()
    .slice(0, 155);
  const ogImage = product.images?.[0] || product.image || '';
  return [
    { title: `${product.seoTitle || product.name} — VCA TCG` },
    { name: 'description', content: cleanDesc },
    { property: 'og:title', content: product.name },
    { property: 'og:description', content: cleanDesc },
    ...(ogImage ? [{ property: 'og:image', content: ogImage }] : []),
  ];
};

export default function ProductDetailPage({ loaderData }: Route.ComponentProps) {
  const { product, related } = loaderData as unknown as {
    product: any;
    related: any[];
  };
  const navigate = useNavigate();

  const variants: any[] = product.variants || [];
  const [selectedVariantId, setSelectedVariantId] = useState<string | undefined>(variants.length > 0 ? variants[0].id : undefined);

  const selectedVariant = variants.find((v) => v.id === selectedVariantId);
  const displayPrice = selectedVariant?.price ?? product.price;
  const displayStock = selectedVariant ? selectedVariant.stock : product.stock;
  const isOutOfStock = typeof displayStock === 'number' && displayStock <= 0;

  const images: string[] = Array.from(
    new Set([
      ...(selectedVariant?.image ? [selectedVariant.image] : []),
      ...(Array.isArray(product.images) ? product.images : []),
      ...(product.image ? [product.image] : []),
    ]),
  ).filter(Boolean);

  const discount =
    product.comparePrice && product.comparePrice > displayPrice
      ? Math.round((1 - displayPrice / product.comparePrice) * 100)
      : null;

  const handleAddToCart = (goToCart = false) => {
    if (!store.user) {
      toast.error('Vui lòng đăng nhập để thêm vào giỏ hàng');
      navigate('/login');
      return;
    }
    if (isOutOfStock) {
      toast.error('Sản phẩm tạm hết hàng');
      return;
    }
    addToCart(
      {
        id: product.id,
        name: product.name,
        category: product.category || '',
        price: displayPrice,
        sold: product.sold || 0,
        badges: product.badges || [],
        image: images[0] || '',
      },
      selectedVariant
        ? {
            id: selectedVariant.id,
            name: selectedVariant.name,
            price: selectedVariant.price,
            image: selectedVariant.image,
          }
        : undefined,
    );
    toast.success('Đã thêm vào giỏ hàng');
    if (goToCart) navigate('/cart');
  };

  return (
    <div className="bg-bg-color min-h-[85vh] py-8 dark:bg-[#0b0e12]">
      <div className="container">
        {/* Breadcrumb */}
        <nav aria-label="Breadcrumb" className="text-muted-foreground mb-6 flex flex-wrap items-center gap-1.5 text-xs font-medium">
          <Link to="/" className="hover:text-brand-dark dark:hover:text-white">
            Trang chủ
          </Link>
          <ChevronRight className="h-3.5 w-3.5" />
          <Link to="/products" className="hover:text-brand-dark dark:hover:text-white">
            Cửa hàng
          </Link>
          <ChevronRight className="h-3.5 w-3.5" />
          <span className="text-text-main line-clamp-1 font-semibold dark:text-white">{product.name}</span>
        </nav>

        {/* Main Product Panel */}
        <div className="border-line grid grid-cols-1 gap-8 rounded-3xl border bg-white p-5 shadow-sm md:p-8 lg:grid-cols-12 dark:border-white/10 dark:bg-[#171c22]">
          <div className="lg:col-span-5">
            <ImageGallery images={images} alt={product.name} />
          </div>

          <div className="flex flex-col justify-between lg:col-span-7">
            <div>
              {/* Badges */}
              <div className="mb-3 flex flex-wrap items-center gap-2">
                {(product.badgeItems?.length
                  ? product.badgeItems
                  : (product.badges || []).map((b: string) => ({ id: b, name: b, color: null }))
                ).map((b: any) => (
                  <span
                    key={b.id}
                    style={{ backgroundColor: b.color || '#17397d' }}
                    className="rounded-lg px-2.5 py-1 text-[11px] font-extrabold tracking-wide text-white uppercase shadow-xs"
                  >
                    {b.name}
                  </span>
                ))}
                {discount && discount > 0 && (
                  <span className="rounded-lg bg-[#e11d48] px-2.5 py-1 text-[11px] font-extrabold text-white">
                    Tiết kiệm {discount}%
                  </span>
                )}
              </div>

              <h1 className="text-text-main mb-3 text-2xl leading-tight font-black tracking-tight md:text-3xl dark:text-white">
                {product.name}
              </h1>

              {/* Price block */}
              <div className="bg-ivory mb-5 flex flex-wrap items-baseline gap-3 rounded-2xl border border-[#17397d]/15 p-4 dark:border-[#17397d]/20 dark:bg-[#1f1912]">
                <span className="text-brand-dark dark:text-brand-light text-3xl font-black">
                  {displayPrice.toLocaleString('vi-VN')} ₫
                </span>
                {product.comparePrice && product.comparePrice > displayPrice && (
                  <span className="text-muted-foreground text-base line-through">
                    {product.comparePrice.toLocaleString('vi-VN')} ₫
                  </span>
                )}
              </div>

              {/* Variants */}
              {variants.length > 0 && (
                <div className="mb-6">
                  <div className="text-muted-foreground mb-2.5 text-xs font-bold tracking-wider uppercase">Chọn phiên bản</div>
                  <div className="flex flex-wrap gap-2.5">
                    {variants.map((v) => {
                      const active = v.id === selectedVariantId;
                      return (
                        <button
                          key={v.id}
                          type="button"
                          onClick={() => setSelectedVariantId(v.id)}
                          className={`cursor-pointer rounded-xl border px-3.5 py-2 text-left text-sm transition-all ${
                            active
                              ? 'border-brand bg-brand-soft text-brand-dark ring-brand/20 dark:bg-brand-dark/20 font-bold ring-2 dark:text-white'
                              : 'border-line hover:border-brand/50 bg-white dark:border-white/10 dark:bg-white/5 dark:text-gray-200'
                          }`}
                        >
                          <div>{v.name}</div>
                          <div className="text-xs opacity-80">{v.price.toLocaleString('vi-VN')} ₫</div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Stock & Sold */}
              <div className="mb-6 flex flex-wrap items-center gap-4 text-sm">
                <div className="flex items-center gap-1.5">
                  <CheckCircle2 className={`h-4 w-4 ${isOutOfStock ? 'text-red-500' : 'text-emerald-600'}`} />
                  <span className="font-semibold dark:text-gray-200">
                    {isOutOfStock ? 'Tạm hết hàng' : `Còn ${displayStock} sản phẩm`}
                  </span>
                </div>
                <span className="text-muted-foreground">•</span>
                <span className="text-muted-foreground">Đã bán: {product.sold || 0}</span>
              </div>

              {/* Action Buttons */}
              <div className="mb-6 flex flex-col gap-3 sm:flex-row">
                {isOutOfStock ? (
                  <AppTooltip content="Sản phẩm tạm thời hết hàng">
                    <span className="flex-1">
                      <Button type="button" size="lg" disabled className="h-12 w-full rounded-xl font-bold">
                        <ShoppingCart className="mr-2 h-4 w-4" /> Tạm hết hàng
                      </Button>
                    </span>
                  </AppTooltip>
                ) : (
                  <>
                    <Button
                      type="button"
                      size="lg"
                      variant="outline"
                      onClick={() => handleAddToCart(false)}
                      className="border-brand text-brand-dark hover:bg-brand-soft h-12 flex-1 cursor-pointer rounded-xl font-bold dark:text-white"
                    >
                      <ShoppingCart className="mr-2 h-4 w-4" /> Thêm vào giỏ hàng
                    </Button>
                    <Button
                      type="button"
                      size="lg"
                      onClick={() => handleAddToCart(true)}
                      className="bg-brand hover:bg-brand-dark h-12 flex-1 cursor-pointer rounded-xl font-black text-white shadow-md"
                    >
                      <Sparkles className="mr-2 h-4 w-4" /> Mua ngay
                    </Button>
                  </>
                )}
              </div>
            </div>

            {/* Trust badges */}
            <div className="grid grid-cols-1 gap-3 border-t pt-5 sm:grid-cols-2 dark:border-white/10">
              <div className="border-line flex items-center gap-3 rounded-xl border bg-gray-50/70 p-3 dark:border-white/10 dark:bg-white/5">
                <ShieldCheck className="text-brand h-6 w-6 shrink-0" />
                <div>
                  <div className="text-muted-foreground text-xs">Cam kết kiểm định</div>
                  <div className="text-sm font-bold dark:text-white">Chính hãng 100%</div>
                </div>
              </div>
              <div className="border-line flex items-center gap-3 rounded-xl border bg-gray-50/70 p-3 dark:border-white/10 dark:bg-white/5">
                <Truck className="text-brand h-6 w-6 shrink-0" />
                <div>
                  <div className="text-muted-foreground text-xs">Đóng gói chống sốc</div>
                  <div className="text-sm font-bold dark:text-white">Giao nhanh toàn quốc</div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Description & Specs Tabs */}
        <div className="border-line mt-8 rounded-3xl border bg-white p-6 shadow-sm dark:border-white/10 dark:bg-[#171c22]">
          <Tabs defaultValue="description">
            <TabsList className="mb-4">
              <TabsTrigger value="description">Mô tả chi tiết</TabsTrigger>
              <TabsTrigger value="specs">Thông số sản phẩm</TabsTrigger>
            </TabsList>
            <TabsContent value="description">
              {product.description ? (
                <div
                  className="prose prose-sm dark:prose-invert max-w-none text-gray-700 dark:text-gray-300"
                  dangerouslySetInnerHTML={{ __html: product.description }}
                />
              ) : (
                <p className="text-muted-foreground text-sm">Đang cập nhật mô tả chi tiết cho sản phẩm này.</p>
              )}
            </TabsContent>
            <TabsContent value="specs">
              <div className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
                <div className="flex justify-between rounded-xl border p-3 dark:border-white/10">
                  <span className="text-muted-foreground">Loại sản phẩm</span>
                  <span className="font-semibold dark:text-white">
                    {product.type === 'MYSTERY_BAG' ? 'Túi mù Mystery Bag' : 'Sản phẩm sưu tầm'}
                  </span>
                </div>
                <div className="flex justify-between rounded-xl border p-3 dark:border-white/10">
                  <span className="text-muted-foreground">Tình trạng kho</span>
                  <span className="font-semibold dark:text-white">{displayStock} sản phẩm</span>
                </div>
              </div>
            </TabsContent>
          </Tabs>
        </div>

        {/* Related Products Carousel */}
        {related.length > 0 && (
          <section className="mt-12">
            <div className="mb-5 flex items-center justify-between">
              <h2 className="text-xl font-bold tracking-tight dark:text-white">Sản phẩm tương tự</h2>
              <Button variant="link" onClick={() => navigate('/products')} className="text-brand-dark font-bold">
                Xem tất cả →
              </Button>
            </div>
            <Carousel opts={{ align: 'start' }} className="w-full">
              <CarouselContent className="-ml-4">
                {related.map((item) => (
                  <CarouselItem key={item.id} className="pl-4 sm:basis-1/2 lg:basis-1/3">
                    <ProductCard product={item} />
                  </CarouselItem>
                ))}
              </CarouselContent>
              <div className="mt-4 flex justify-end gap-2">
                <CarouselPrevious className="static translate-y-0" />
                <CarouselNext className="static translate-y-0" />
              </div>
            </Carousel>
          </section>
        )}
      </div>
    </div>
  );
}
