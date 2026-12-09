import type { Route } from './+types/_index';
import type { ProductCardItem } from '~/components/store/ProductCard';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { ChevronRight, Package, Search, SlidersHorizontal } from 'lucide-react';
import { toast } from 'sonner';
import { getDb } from '~/.server/db';
import { requireFeature } from '~/.server/features';
import { listActiveCategories } from '~/.server/services/category.service';
import { listPublicProducts } from '~/.server/services/product.service';
import { ProductCard } from '~/components/store/ProductCard';
import { Button } from '~/components/ui/button';
import { Input } from '~/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '~/components/ui/select';
import { addToCart, store } from '~/lib/store';

export async function loader({ request, context }: Route.LoaderArgs) {
  await requireFeature(context, 'shop');
  const url = new URL(request.url);
  const category = url.searchParams.get('category') ?? undefined;
  const search = url.searchParams.get('q') ?? undefined;
  const sort = (url.searchParams.get('sort') as 'new' | 'price_asc' | 'price_desc') || 'new';
  const cursor = url.searchParams.get('cursor') ?? undefined;

  const db = getDb(context);
  const [categories, { items, nextCursor }] = await Promise.all([
    listActiveCategories(db),
    listPublicProducts(db, { category, search, sort, cursor, limit: 24 }),
  ]);

  return {
    categories,
    items,
    nextCursor,
    filters: { category: category || 'all', search: search || '', sort },
  };
}

export const meta: Route.MetaFunction = () => [
  { title: 'Cửa hàng — VCA TCG' },
  {
    name: 'description',
    content: 'Khám phá thẻ Pokémon đã thẩm định PSA, Túi mù Mystery Bag, Booster Box nguyên seal và phụ kiện bảo quản cao cấp.',
  },
];

export default function ProductsPage({ loaderData }: Route.ComponentProps) {
  const { categories, items, nextCursor, filters } = loaderData as unknown as {
    categories: { id: string; name: string; slug: string }[];
    items: any[];
    nextCursor: string | null;
    filters: { category: string; search: string; sort: string };
  };
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const updateFilter = (key: string, value: string | undefined) => {
    const next = new URLSearchParams(searchParams);
    next.delete('cursor');
    if (!value || value === 'all') {
      next.delete(key);
    } else {
      next.set(key, value);
    }
    setSearchParams(next);
  };

  const handleAddToCart = (product: ProductCardItem) => {
    if (!store.user) {
      toast.error('Vui lòng đăng nhập để thêm vào giỏ hàng');
      navigate('/login');
      return;
    }
    addToCart({
      id: product.id,
      name: product.name,
      category: '',
      price: product.price,
      sold: product.sold || 0,
      badges: product.badges || [],
      image: product.images?.[0] || product.image || '',
    });
    toast.success('Đã thêm vào giỏ hàng');
  };

  return (
    <div className="bg-bg-color min-h-screen py-10 dark:bg-[#0b0e12]">
      <div className="container">
        {/* Header */}
        <div className="border-line mb-8 flex flex-col justify-between gap-4 border-b pb-6 md:flex-row md:items-end dark:border-white/10">
          <div>
            <nav aria-label="Breadcrumb" className="text-muted-foreground mb-2 flex items-center gap-1.5 text-xs">
              <Link to="/" className="hover:text-brand-dark">
                Trang chủ
              </Link>
              <ChevronRight className="h-3.5 w-3.5" />
              <span className="text-foreground font-semibold">Cửa hàng</span>
            </nav>
            <h1 className="text-3xl font-black tracking-tight dark:text-white">Cửa hàng VCA TCG</h1>
            <p className="text-muted-foreground mt-1 text-sm">
              Thẻ Pokémon chính hãng, túi mù và phụ kiện bảo quản do VCA tự tay tuyển chọn.
            </p>
          </div>

          {/* Search & Sort Controls */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative w-full sm:w-64">
              <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2" />
              <Input
                defaultValue={filters.search}
                placeholder="Tìm sản phẩm..."
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    updateFilter('q', (e.target as HTMLInputElement).value.trim() || undefined);
                  }
                }}
                className="h-10 rounded-xl bg-white pl-9 dark:bg-[#171c22]"
              />
            </div>

            <Select value={filters.sort} onValueChange={(v) => updateFilter('sort', v)}>
              <SelectTrigger className="h-10 w-[180px] rounded-xl bg-white dark:bg-[#171c22]">
                <SlidersHorizontal className="text-muted-foreground mr-2 h-3.5 w-3.5" />
                <SelectValue placeholder="Sắp xếp" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="new">Mới nhất</SelectItem>
                <SelectItem value="price_asc">Giá tăng dần</SelectItem>
                <SelectItem value="price_desc">Giá giảm dần</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-8 lg:grid-cols-[240px_1fr]">
          {/* Sidebar Categories */}
          <aside className="h-fit">
            <div className="border-line rounded-2xl border bg-white p-3 shadow-sm dark:border-white/10 dark:bg-[#171c22]">
              <div className="text-muted-foreground px-2.5 py-2 text-xs font-extrabold tracking-wider uppercase">Danh mục</div>
              <div className="flex flex-col gap-1">
                <button
                  type="button"
                  onClick={() => updateFilter('category', 'all')}
                  className={`flex w-full cursor-pointer items-center justify-between rounded-xl px-3 py-2.5 text-left text-sm transition-colors ${
                    filters.category === 'all'
                      ? 'bg-brand-soft text-brand-dark dark:bg-brand-dark/20 dark:text-brand-light font-bold'
                      : 'text-muted-foreground hover:bg-muted dark:hover:bg-white/5 dark:hover:text-white'
                  }`}
                >
                  <span>Tất cả sản phẩm</span>
                  <ChevronRight className="h-4 w-4 opacity-50" />
                </button>
                {categories.map((cat) => {
                  const isActive = filters.category === cat.slug || filters.category === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => updateFilter('category', cat.slug)}
                      className={`flex w-full cursor-pointer items-center justify-between rounded-xl px-3 py-2.5 text-left text-sm transition-colors ${
                        isActive
                          ? 'bg-brand-soft text-brand-dark dark:bg-brand-dark/20 dark:text-brand-light font-bold'
                          : 'text-muted-foreground hover:bg-muted dark:hover:bg-white/5 dark:hover:text-white'
                      }`}
                    >
                      <span className="line-clamp-1">{cat.name}</span>
                      <ChevronRight className="h-4 w-4 shrink-0 opacity-50" />
                    </button>
                  );
                })}
              </div>
            </div>
          </aside>

          {/* Product Grid */}
          <div>
            {items.length === 0 ? (
              <div className="border-line flex flex-col items-center justify-center rounded-3xl border border-dashed bg-white px-6 py-16 text-center dark:border-white/10 dark:bg-[#171c22]">
                <div className="bg-brand-soft text-brand-dark dark:text-brand-light mb-4 flex h-14 w-14 items-center justify-center rounded-2xl dark:bg-white/5">
                  <Package className="h-7 w-7" />
                </div>
                <h2 className="text-lg font-bold dark:text-white">Không tìm thấy sản phẩm phù hợp</h2>
                <p className="text-muted-foreground mt-1 max-w-md text-sm">
                  Thử xóa bộ lọc hoặc chuyển sang danh mục khác để khám phá các thẻ Pokémon &amp; Mystery Bag hiện có.
                </p>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setSearchParams(new URLSearchParams())}
                  className="mt-5 rounded-xl font-bold"
                >
                  Xem tất cả sản phẩm
                </Button>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
                  {items.map((product) => (
                    <ProductCard key={product.id} product={product} onAddToCart={handleAddToCart} />
                  ))}
                </div>

                {nextCursor && (
                  <div className="mt-8 flex justify-center">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => {
                        const next = new URLSearchParams(searchParams);
                        next.set('cursor', nextCursor);
                        setSearchParams(next);
                      }}
                      className="rounded-xl px-8 font-bold"
                    >
                      Tải thêm sản phẩm
                    </Button>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
