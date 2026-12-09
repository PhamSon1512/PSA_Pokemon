import type { Route } from './+types/_index';
import type { SiteSettings } from '~/.server/services/settings.service';
import type { Category, FeaturedItem, Testimonial } from '~/models';
import { useEffect, useState } from 'react';
import { useFetcher, useNavigate } from 'react-router';
import Autoplay from 'embla-carousel-autoplay';
import { CheckCircle2, ChevronRight, FileBadge, QrCode, Quote, Search, ShieldCheck, Star } from 'lucide-react';
import { toast } from 'sonner';
import { getDb } from '~/.server/db';
import { requireFeature } from '~/.server/features';
import { searchCards } from '~/.server/services/card.service';
import { listActiveCategories } from '~/.server/services/category.service';
import { listFeaturedItems } from '~/.server/services/featured-item.service';
import { getPublicProducts } from '~/.server/services/product.service';
import { getAutoloadSettings } from '~/.server/services/settings.service';
import { listVisibleTestimonials } from '~/.server/services/testimonial.service';
import { ProductCard } from '~/components/store/ProductCard';
import { Button } from '~/components/ui/button';
import { Carousel, CarouselContent, CarouselItem, CarouselNext, CarouselPrevious } from '~/components/ui/carousel';
import { addToCart, store } from '~/lib/store';

export async function loader({ context }: Route.LoaderArgs) {
  await requireFeature(context, 'grading');
  const db = getDb(context);
  const rawSettings = await getAutoloadSettings(db);
  const minRating = parseInt(rawSettings['testimonials.min_rating'] ?? '1', 10) || 1;
  const [showcaseCards, products, categories, testimonials, featuredItems] = await Promise.all([
    searchCards(db, ''),
    getPublicProducts(db),
    listActiveCategories(db),
    listVisibleTestimonials(db, minRating),
    listFeaturedItems(db, 'homepage'),
  ]);
  return { showcaseCards, products, categories, settings: rawSettings, testimonials, featuredItems };
}

export const meta = ({ data }: Route.MetaArgs) => {
  const settings = data?.settings as unknown as SiteSettings | undefined;
  const siteName = settings?.site?.name || 'VCA TCG';
  const tagline = settings?.site?.tagline || 'Xác thực & Giao dịch Giá trị Sưu tầm';
  const desc = settings?.site?.description || 'Nền tảng xác thực, thẩm định và giao dịch thẻ sưu tầm tại Việt Nam.';
  return [{ title: `Thẩm định & Xác thực thẻ — ${siteName}` }, { name: 'description', content: desc }];
};

export default function IndexPage({ loaderData }: Route.ComponentProps) {
  const { showcaseCards, products, categories, settings, testimonials, featuredItems } = loaderData as unknown as {
    showcaseCards: any[];
    products: any[];
    categories: Category[];
    settings: SiteSettings;
    testimonials: Testimonial[];
    featuredItems: any[];
  };

  const navigate = useNavigate();
  const [searchCode, setSearchCode] = useState('');
  const [activeCategorySlug, setActiveCategorySlug] = useState<string>('all');

  const fetcher = useFetcher();

  // Wait until typing pauses: one D1 query per search instead of one per keystroke.
  useEffect(() => {
    const q = searchCode.trim();
    if (q.length < 2) return;
    const t = setTimeout(() => fetcher.load(`/api/public/cards/search?q=${encodeURIComponent(q)}`), 300);
    return () => clearTimeout(t);
  }, [searchCode]);

  const searchResults = (fetcher.data as any[]) || [];

  const handleSearch = (e?: React.FormEvent, cert?: string) => {
    if (e) e.preventDefault();
    const code = cert || searchCode.trim();
    if (code) {
      navigate(`/verify/${code}`);
    }
  };

  const handleChipClick = (code: string) => {
    setSearchCode(code);
  };

  const handleAddToCart = (product: any) => {
    if (!store.user) {
      toast.error('Vui lòng đăng nhập để thêm vào giỏ hàng');
      navigate('/login');
      return;
    }
    addToCart(product);
    toast.success('Sản phẩm đã được thêm vào giỏ hàng');
  };

  const heroTitle = settings?.site?.heroTitle || 'VCA TCG — Xác thực giá trị. Nâng tầm bộ sưu tập.';
  const heroSubtitle =
    settings?.site?.heroSubtitle || 'Khám phá hồ sơ thẻ, kiểm tra chứng nhận và đưa ra quyết định sở hữu với đầy đủ thông tin.';

  return (
    <>
      {/* ── HERO BANNER ── */}
      <section className="from-vca-950 via-vca-800 to-vca-900 relative min-h-[355px] overflow-hidden bg-gradient-to-br px-0 pt-9 pb-10">
        <div className="pointer-events-none absolute top-[38px] -left-[70px] h-[210px] w-[280px] skew-x-[-14deg] bg-gradient-to-br from-transparent from-[38%] via-[rgba(226,196,131,0.18)] via-[44%] to-transparent to-[45%] opacity-55"></div>
        <div className="pointer-events-none absolute -right-[60px] -bottom-[15px] h-[250px] w-[360px] rotate-180 skew-x-[12deg] bg-gradient-to-br from-transparent from-[42%] via-[rgba(226,196,131,0.14)] via-[49%] to-transparent to-[50%] opacity-55"></div>

        <div className="relative z-10 container flex flex-col items-center text-center">
          <span className="mb-2 inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1.5 text-[11px] font-extrabold tracking-[0.3px] text-[#fff2d9]">
            ✦ AUTHENTICATE • GRADE • DISCOVER • TRADE
          </span>
          <h1 className="my-1.5 flex w-full flex-col items-center justify-center gap-1 text-[26px] leading-[1.15] font-bold tracking-tight text-white md:flex-row md:gap-2 md:text-[32px] lg:text-[40px]">
            <span>{heroTitle}</span>
          </h1>
          <p className="text-vca-100 mt-2 mb-6 max-w-[760px] text-sm leading-[1.65] md:text-base">{heroSubtitle}</p>

          <div className="relative w-full max-w-[860px]">
            <form
              onSubmit={handleSearch}
              className="flex w-full flex-col items-center gap-2 overflow-hidden rounded-3xl border-[6px] border-white/20 bg-white/40 p-1.5 shadow-[0_18px_38px_rgba(64,24,0,0.28)] backdrop-blur-md md:flex-row"
            >
              <div className="flex min-h-[60px] w-full flex-1 items-center gap-2.5 rounded-2xl bg-white px-4 shadow-inner">
                <Search className="text-muted-foreground h-5 w-5" />
                <input
                  type="text"
                  value={searchCode}
                  onChange={(e) => setSearchCode(e.target.value)}
                  placeholder="Nhập mã chứng nhận (#...) hoặc tên thẻ"
                  className="w-full border-0 bg-transparent text-[15px] outline-none placeholder:text-[#a6adb7]"
                />
              </div>
              <button
                type="submit"
                className="bg-brand hover:bg-brand-dark w-full cursor-pointer rounded-2xl px-8 py-4 text-sm font-[850] text-white shadow-lg transition-transform active:scale-95 md:h-[60px] md:w-auto md:min-w-[160px] md:py-0"
              >
                Tra cứu
              </button>
            </form>

            {/* Autocomplete Dropdown */}
            {searchCode.trim().length >= 2 && searchResults.length > 0 && (
              <div className="absolute top-[80px] z-50 w-full overflow-hidden rounded-2xl border border-gray-100 bg-white text-left shadow-2xl dark:border-white/10 dark:bg-[#1a1f26]">
                {searchResults.map((card: any) => (
                  <div
                    key={card.id}
                    onClick={() => handleSearch(undefined, card.certNumber)}
                    className="flex cursor-pointer items-center gap-4 border-b border-gray-50 p-4 hover:bg-gray-50 dark:border-white/5 dark:hover:bg-white/5"
                  >
                    <div className="h-12 w-8 flex-shrink-0 overflow-hidden rounded bg-gray-100 dark:bg-black/50">
                      {card.frontImage && (
                        <img loading="lazy" decoding="async" alt="" src={card.frontImage} className="h-full w-full object-cover" />
                      )}
                    </div>
                    <div>
                      <div className="text-sm font-bold text-gray-900 dark:text-white">#{card.certNumber}</div>
                      <div className="line-clamp-1 text-xs text-gray-500 dark:text-gray-400">{card.cardName}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="mt-4 flex w-full max-w-[860px] flex-wrap items-center justify-center gap-2 md:justify-start">
            <span className="text-vca-100 text-sm font-semibold">Gợi ý:</span>
            {showcaseCards.slice(0, 3).map((card: any, idx: number) => {
              const displayLabel = idx % 2 === 0 ? `#${card.certNumber}` : card.subject || `#${card.certNumber}`;
              return (
                <button
                  key={card.id}
                  type="button"
                  onClick={() => handleChipClick(card.certNumber)}
                  className="cursor-pointer rounded-lg border border-white/40 bg-white/10 px-3 py-1.5 text-[12px] font-bold text-white shadow-[0_4px_0_rgba(255,255,255,0.15)] transition-transform hover:bg-white/20 active:translate-y-1 active:shadow-none"
                >
                  {displayLabel}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* ── CỬA HÀNG (MARKET) ── */}
      <section className="bg-bg-color py-14 dark:bg-[#0b0e12]" id="shop">
        <div className="container">
          <div className="mb-6 flex flex-col items-start justify-between gap-5 md:flex-row md:items-center">
            <div className="shrink-0">
              <h2 className="m-0 text-2xl font-bold tracking-tight dark:text-white">Cửa hàng VCA TCG</h2>
              <p className="text-muted-foreground mt-1.5 text-sm dark:text-gray-400">
                Phụ kiện và thẻ chọn lọc, được đội ngũ VCA dùng hằng ngày.
              </p>
            </div>
            <Button variant="link" className="text-brand-dark shrink-0 px-0 font-extrabold" onClick={() => navigate('/products')}>
              Xem tất cả →
            </Button>
          </div>

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-[220px_1fr]">
            {/* Sidebar Danh mục động từ DB */}
            <aside className="border-line hidden h-fit rounded-2xl border bg-white p-2.5 shadow-sm lg:block dark:border-white/10 dark:bg-[#171c22]">
              <div className="p-2.5 text-sm font-[850] dark:text-white">Danh mục</div>
              <div
                onClick={() => {
                  setActiveCategorySlug('all');
                  navigate('/products');
                }}
                className={`flex cursor-pointer items-center justify-between rounded-xl p-2.5 text-sm transition-colors ${
                  activeCategorySlug === 'all'
                    ? 'bg-brand-soft text-brand-dark dark:bg-brand-dark/20 dark:text-brand-light font-[750]'
                    : 'hover:bg-brand-soft hover:text-brand-dark text-[#5a616c] dark:text-gray-400 dark:hover:bg-white/5 dark:hover:text-white'
                }`}
              >
                <span>Tất cả sản phẩm</span>
                <ChevronRight className="h-4 w-4 opacity-50" />
              </div>
              {categories.map((cat) => (
                <div
                  key={cat.id}
                  onClick={() => {
                    setActiveCategorySlug(cat.slug);
                    navigate(`/products?category=${cat.slug}`);
                  }}
                  className={`flex cursor-pointer items-center justify-between rounded-xl p-2.5 text-sm transition-colors ${
                    activeCategorySlug === cat.slug
                      ? 'bg-brand-soft text-brand-dark dark:bg-brand-dark/20 dark:text-brand-light font-[750]'
                      : 'hover:bg-brand-soft hover:text-brand-dark text-[#5a616c] dark:text-gray-400 dark:hover:bg-white/5 dark:hover:text-white'
                  }`}
                >
                  <span className="line-clamp-1">{cat.name}</span>
                  <ChevronRight className="h-4 w-4 opacity-50" />
                </div>
              ))}
            </aside>

            {/* Products Carousel */}
            <div className="flex w-full min-w-0 flex-col">
              {products.length === 0 ? (
                <div className="border-line flex flex-col items-center justify-center rounded-2xl border border-dashed bg-white px-6 py-12 text-center dark:border-white/10 dark:bg-[#171c22]">
                  <p className="text-muted-foreground text-sm font-semibold">
                    Sản phẩm mới đang lên kệ, bạn quay lại sau ít hôm nhé.
                  </p>
                </div>
              ) : (
                <Carousel
                  plugins={[Autoplay({ delay: 3000, stopOnMouseEnter: true })]}
                  opts={{
                    align: 'start',
                    loop: products.length > 3,
                  }}
                  className="w-full"
                >
                  <CarouselContent className="-ml-4">
                    {products.map((product: any) => (
                      <CarouselItem key={product.id} className="pl-4 sm:basis-1/2 lg:basis-1/3">
                        <ProductCard product={product} onAddToCart={handleAddToCart} />
                      </CarouselItem>
                    ))}
                  </CarouselContent>
                  {products.length > 1 && (
                    <div className="hidden sm:block">
                      <CarouselPrevious className="-left-4" />
                      <CarouselNext className="-right-4" />
                    </div>
                  )}
                </Carousel>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* ── THẺ ĐÃ KIỂM ĐỊNH ── */}
      <section className="bg-white py-14 dark:bg-[#0b0e12]" id="graded-cards">
        <div className="container">
          <div className="mb-6 flex flex-col items-start justify-between gap-5 md:flex-row md:items-end">
            <div>
              <h2 className="m-0 text-2xl font-bold tracking-tight dark:text-white">Thẻ đã kiểm định</h2>
              <p className="text-muted-foreground mt-1.5 text-sm dark:text-gray-400">
                Những lá bài đã qua quy trình chấm điểm của VCA, kèm mã chứng nhận tra cứu công khai.
              </p>
            </div>
            <Button variant="link" className="text-brand-dark px-0 font-extrabold" onClick={() => navigate('/graded-cards')}>
              Xem tất cả →
            </Button>
          </div>

          <Carousel
            plugins={[Autoplay({ delay: 3500, stopOnMouseEnter: true })]}
            opts={{ align: 'start', loop: true }}
            className="w-full"
          >
            <CarouselContent className="-ml-4">
              {showcaseCards.map((card: any) => (
                <CarouselItem key={card.id} className="pl-4 sm:basis-1/2 lg:basis-1/4">
                  <article
                    className="border-line flex cursor-pointer flex-col overflow-hidden rounded-2xl border bg-white shadow-sm transition-all duration-200 hover:-translate-y-1 hover:shadow-md dark:border-white/10 dark:bg-[#1f242b]"
                    onClick={() => navigate(`/verify/${card.certNumber}`)}
                  >
                    <div className="relative grid h-[240px] place-items-center overflow-hidden bg-gradient-to-br from-[#171c23] to-[#272d35]">
                      {card.itemGrade && (
                        <div className="border-gold-300/40 text-gold-300 absolute top-3 right-3 z-10 rounded-lg border bg-[#111827] px-2 py-1 text-[11px] font-black">
                          {card.itemGrade}
                        </div>
                      )}
                      <div className="flex h-full w-full flex-col overflow-hidden p-4">
                        {card.frontImage ? (
                          <img
                            loading="lazy"
                            decoding="async"
                            src={card.frontImage}
                            className="h-full w-full object-contain"
                            alt={card.cardName}
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center rounded-xl bg-gray-800 text-xs font-bold text-gray-400">
                            No Image
                          </div>
                        )}
                      </div>
                    </div>
                    <div className="flex flex-1 flex-col p-4">
                      <h3 className="mb-1.5 line-clamp-2 text-sm font-bold dark:text-white">{card.cardName}</h3>
                      <div className="text-muted-foreground mt-auto flex flex-wrap gap-2 text-xs">
                        {card.certNumber && <span className="dark:text-gray-400">Cert: #{card.certNumber}</span>}
                      </div>
                      <div className="mt-3 flex items-center justify-between border-t border-gray-100 pt-3 dark:border-white/10">
                        <div className="text-sm font-medium text-gray-500 dark:text-gray-400">Ước tính:</div>
                        <div className="text-brand-dark text-base font-black">{card.psaEstimate || 'N/A'}</div>
                      </div>
                    </div>
                  </article>
                </CarouselItem>
              ))}
            </CarouselContent>
            <div className="hidden sm:block">
              <CarouselPrevious className="-left-4" />
              <CarouselNext className="-right-4" />
            </div>
          </Carousel>
        </div>
      </section>

      {/* ── SẢN PHẨM & THẺ NỔI BẬT (FEATURED ITEMS) ── */}
      {featuredItems && featuredItems.length > 0 && (
        <section className="bg-white py-14 dark:bg-[#0f1217]" id="featured-items">
          <div className="container">
            <div className="mb-6 flex flex-col items-start justify-between gap-5 md:flex-row md:items-end">
              <div>
                <span className="text-brand text-xs font-extrabold tracking-wider uppercase">Tuyển chọn đặc biệt</span>
                <h2 className="mt-1 text-2xl font-bold tracking-tight dark:text-white">Nổi bật trên VCA TCG</h2>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
              {featuredItems.map((fi) => {
                const item = fi.item as any;
                if (!item) return null;
                const isProduct = fi.type === 'product';
                return (
                  <div
                    key={fi.id}
                    onClick={() => navigate(isProduct ? `/products/${fi.refId}` : `/verify/${item.certNumber}`)}
                    className="group border-line flex cursor-pointer flex-col overflow-hidden rounded-2xl border bg-white shadow-sm transition-all hover:-translate-y-1 hover:shadow-md dark:border-white/10 dark:bg-[#1f242b]"
                  >
                    <div className="relative aspect-square overflow-hidden bg-gray-100 dark:bg-gray-800">
                      <img
                        loading="lazy"
                        decoding="async"
                        src={isProduct ? item.images?.[0] || item.image : item.frontImage}
                        alt={isProduct ? item.name : item.cardName}
                        className="h-full w-full object-cover transition-transform group-hover:scale-105"
                      />
                    </div>
                    <div className="p-3">
                      <h4 className="line-clamp-1 text-xs font-bold dark:text-white">{isProduct ? item.name : item.cardName}</h4>
                      <p className="text-brand mt-1 text-xs font-semibold">
                        {isProduct ? `₫${item.price?.toLocaleString('vi-VN')}` : `#${item.certNumber}`}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      )}

      {/* ── ĐÁNH GIÁ TỪ CỘNG ĐỒNG (TESTIMONIALS) ── */}
      {testimonials.length > 0 && (
        <section className="bg-bg-color py-14 dark:bg-[#12161d]" id="testimonials">
          <div className="container">
            <div className="mb-8 flex flex-col items-center text-center">
              <span className="text-brand text-xs font-extrabold tracking-wider uppercase">Cộng đồng tin cậy</span>
              <h2 className="mt-2 text-2xl font-bold tracking-tight md:text-3xl dark:text-white">Đánh giá từ người sưu tầm</h2>
              <p className="text-muted-foreground mt-2 max-w-xl text-sm dark:text-gray-400">
                Cảm nhận thật từ những người sưu tầm đã gửi thẻ và mở túi cùng VCA.
              </p>
            </div>

            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {testimonials.slice(0, 6).map((item) => (
                <div
                  key={item.id}
                  className="relative flex flex-col justify-between rounded-2xl border border-gray-100 bg-white p-6 shadow-sm dark:border-white/10 dark:bg-[#171c22]"
                >
                  <Quote className="text-primary/20 mb-3 size-8" />
                  <p className="text-foreground/90 mb-4 text-sm leading-relaxed italic">"{item.content}"</p>
                  <div className="flex items-center justify-between border-t pt-4 dark:border-white/10">
                    <div className="flex items-center gap-3">
                      {item.avatarUrl ? (
                        <img
                          loading="lazy"
                          decoding="async"
                          src={item.avatarUrl}
                          alt={item.name}
                          className="size-10 rounded-full border object-cover"
                        />
                      ) : (
                        <div className="bg-primary/10 text-primary flex size-10 items-center justify-center rounded-full font-bold">
                          {item.name.charAt(0).toUpperCase()}
                        </div>
                      )}
                      <div>
                        <div className="text-sm font-semibold dark:text-white">{item.name}</div>
                        <div className="text-muted-foreground text-xs">{item.role || 'Collector'}</div>
                      </div>
                    </div>
                    <div className="text-vca-500 flex items-center gap-0.5">
                      {Array.from({ length: 5 }).map((_, idx) => (
                        <Star
                          key={idx}
                          className={`size-3.5 ${
                            idx < (item.rating ?? 5) ? 'fill-vca-500 text-vca-500' : 'text-muted-foreground/30'
                          }`}
                        />
                      ))}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* ── TRUST SECTION ── */}
      <section className="bg-white py-14 dark:bg-[#0f1217]" id="trust">
        <div className="container">
          <div className="mb-6 flex flex-col items-start justify-between gap-5 md:flex-row md:items-end">
            <div>
              <h2 className="m-0 text-2xl font-bold tracking-tight dark:text-white">Xác thực trước khi sở hữu</h2>
              <p className="text-muted-foreground mt-1.5 text-sm dark:text-gray-400">
                Một hồ sơ rõ ràng giúp giá trị sưu tầm được nhìn nhận minh bạch — từ lúc xác thực đến khi chuyển giao.
              </p>
            </div>
            <Button variant="link" className="text-brand-dark px-0 font-extrabold" onClick={() => navigate('/verify')}>
              Khám phá cách hoạt động →
            </Button>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[
              {
                icon: <FileBadge />,
                title: 'Hồ sơ xác thực',
                desc: 'Mã chứng nhận liên kết trực tiếp với hồ sơ thẻ, giúp việc tra cứu và đối chiếu trở nên rõ ràng.',
              },
              {
                icon: <QrCode />,
                title: 'Hình ảnh đối chiếu',
                desc: 'Hình ảnh mặt trước và mặt sau hỗ trợ người sưu tầm kiểm tra thông tin thẻ trước khi sở hữu.',
              },
              {
                icon: <CheckCircle2 />,
                title: 'Quy trình thẩm định',
                desc: 'Thông tin được ghi nhận theo quy trình nhất quán, từ tiếp nhận đến hoàn thiện hồ sơ.',
              },
              {
                icon: <ShieldCheck />,
                title: 'Tra cứu thuận tiện',
                desc: 'Kiểm tra thông tin chứng nhận nhanh chóng ngay trên nền tảng VCA TCG.',
              },
            ].map((trust, idx) => (
              <div
                key={idx}
                className="group border-line hover:border-brand/30 rounded-2xl border bg-white p-5 shadow-sm transition-all duration-300 hover:scale-[1.02] hover:shadow-lg dark:border-white/10 dark:bg-[#171c22]"
              >
                <div className="from-brand-soft text-brand-dark dark:from-brand-dark/30 dark:to-brand-dark/10 dark:text-brand-light to-vca-100 mb-4 grid h-14 w-14 place-items-center rounded-xl bg-gradient-to-br transition-transform group-hover:scale-110">
                  {trust.icon}
                </div>
                <h3 className="mb-1.5 text-sm font-bold dark:text-white">{trust.title}</h3>
                <p className="text-muted-foreground mb-3 text-xs leading-relaxed dark:text-gray-400">{trust.desc}</p>
                {idx === 0 && <div className="text-brand text-xs font-semibold">2,000+ thẻ đã xác thực</div>}
                {idx === 2 && <div className="text-brand text-xs font-semibold">500+ người sưu tầm tin dùng</div>}
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── PREMIUM CTA SECTION ── */}
      <section className="border-vca-900/10 from-vca-50 to-ivory dark:via-vca-950 relative overflow-hidden border-t bg-gradient-to-br via-white py-20 dark:border-white/10 dark:from-[#0b1324] dark:to-[#060d1d]">
        <div className="bg-brand/10 dark:bg-brand/20 absolute top-0 left-1/4 h-[300px] w-[300px] -translate-y-1/2 rounded-full blur-[100px]"></div>
        <div className="bg-vca-400/20 dark:bg-vca-600/10 absolute right-1/4 bottom-0 h-[400px] w-[400px] translate-y-1/2 rounded-full blur-[120px]"></div>

        <div className="relative z-10 container flex flex-col items-center justify-center text-center">
          <span className="border-brand/20 dark:border-brand/30 bg-brand/5 dark:bg-brand/10 text-brand-dark dark:text-brand-light mb-4 inline-block rounded-full border px-4 py-1.5 text-xs font-extrabold tracking-widest">
            BẮT ĐẦU NGAY HÔM NAY
          </span>
          <h2 className="m-0 max-w-2xl text-[32px] leading-tight font-black text-gray-900 md:text-[44px] dark:text-white">
            Xây dựng bộ sưu tập với sự{' '}
            <span className="from-brand-dark to-brand dark:from-gold-300 dark:to-ruby-600 bg-gradient-to-r bg-clip-text text-transparent">
              tự tin tuyệt đối
            </span>
          </h2>
          <p className="mt-4 mb-8 max-w-2xl text-base text-gray-600 md:text-lg dark:text-[#aeb5be]">
            Đăng ký tài khoản để quản lý thẻ, gửi yêu cầu thẩm định và khám phá những giá trị mới cho bộ sưu tập của bạn với quy
            trình minh bạch nhất.
          </p>
          <div className="flex w-full flex-col justify-center gap-4 sm:flex-row">
            <Button
              size="lg"
              className="group from-brand to-ruby-600 relative overflow-hidden rounded-2xl border-0 bg-gradient-to-br px-10 py-7 font-black text-white shadow-[0_10px_40px_rgba(242,138,0,0.25)] transition-all hover:scale-105 hover:shadow-[0_15px_60px_rgba(242,138,0,0.4)] dark:shadow-[0_0_40px_rgba(242,138,0,0.3)] dark:hover:shadow-[0_0_60px_rgba(242,138,0,0.5)]"
              onClick={() => navigate('/grading/submit')}
            >
              <div className="absolute inset-0 translate-y-full bg-white/20 transition-transform duration-300 ease-out group-hover:translate-y-0"></div>
              <span className="relative z-10 text-lg">Gửi thẻ thẩm định ngay</span>
            </Button>
            <Button
              size="lg"
              variant="outline"
              className="rounded-2xl border-gray-200 bg-white px-10 py-7 font-bold text-gray-700 shadow-sm transition-all hover:bg-gray-50 dark:border-white/20 dark:bg-white/5 dark:text-white dark:backdrop-blur-sm dark:hover:bg-white/10 dark:hover:text-white"
              onClick={() => navigate('/register')}
            >
              Tạo tài khoản miễn phí
            </Button>
          </div>
        </div>
      </section>
    </>
  );
}
