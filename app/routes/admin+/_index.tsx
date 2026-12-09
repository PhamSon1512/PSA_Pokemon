import type { Route } from './+types/_index';
import type { DashboardData } from '~/.server/services/dashboard.service';
import { Link, useNavigate, useNavigation, useRouteError } from 'react-router';
import {
  AlertTriangle,
  CheckCircle2,
  CircleDollarSign,
  ClipboardCheck,
  ExternalLink,
  Gift,
  Package,
  Plus,
  Receipt,
  RefreshCw,
  Settings,
  ShoppingBag,
  Truck,
  UserPlus,
  Wallet,
} from 'lucide-react';
import { getDb } from '~/.server/db';
import { requireAdminSession } from '~/.server/guard';
import { cached } from '~/.server/isolate-cache';
import { getDashboard } from '~/.server/services/dashboard.service';
import {
  formatDayMonth,
  formatNumber,
  formatTime,
  formatVnd,
  ORDER_STATUS_LABELS,
  ORDER_STATUS_TONES,
} from '~/components/admin/dashboard/format';
import { KpiCard } from '~/components/admin/dashboard/KpiCard';
import { OrderStatusChart } from '~/components/admin/dashboard/OrderStatusChart';
import { DASHBOARD_PERIODS, parsePeriod } from '~/components/admin/dashboard/period';
import { RevenueChart } from '~/components/admin/dashboard/RevenueChart';
import { Button } from '~/components/ui/button';
import { StatusBadge } from '~/components/ui/status-badge';

export async function loader({ request, context }: Route.LoaderArgs) {
  await requireAdminSession(request, context);
  const period = parsePeriod(new URL(request.url).searchParams.get('period'));
  // Heavy aggregate: computed at most once a minute per isolate and period.
  return cached(`admin:dashboard:${period}`, 60_000, () => getDashboard(getDb(context), period));
}

export const meta = () => [{ title: 'Tổng quan Kinh doanh — VCA TCG Admin' }];

function Card({
  title,
  subtitle,
  action,
  children,
  className = '',
}: {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section
      className={`border-line rounded-2xl border bg-white p-5 shadow-xs dark:border-white/10 dark:bg-[#171c22] ${className}`}
    >
      <div className="mb-3 flex items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-gray-900 dark:text-white">{title}</h2>
          {subtitle && <p className="text-muted-foreground text-xs">{subtitle}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

function SeeAll({ to, children = 'Xem tất cả →' }: { to: string; children?: React.ReactNode }) {
  return (
    <Link to={to} className="text-vca-600 dark:text-vca-300 shrink-0 text-xs font-bold hover:underline">
      {children}
    </Link>
  );
}

/** Ranked list with a proportion bar (one hue); values always written as text. */
function RankList({
  rows,
  empty,
}: {
  rows: { key: string; name: string; value: number; valueText: string; meta: string; to?: string }[];
  empty: string;
}) {
  if (rows.length === 0) return <div className="text-muted-foreground py-10 text-center text-sm">{empty}</div>;
  const max = Math.max(...rows.map((r) => r.value), 1);
  return (
    <ol className="space-y-3">
      {rows.map((r, i) => {
        const inner = (
          <>
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="min-w-0 truncate font-semibold text-gray-900 dark:text-white">
                <span className="text-muted-foreground mr-2 text-xs tabular-nums">{i + 1}.</span>
                {r.name}
              </span>
              <span className="shrink-0 font-bold text-gray-900 tabular-nums dark:text-white">{r.valueText}</span>
            </div>
            <div className="mt-1 flex items-center gap-3">
              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-gray-100 dark:bg-white/10">
                <div
                  className="h-full rounded-full bg-[#257de0] dark:bg-[#338ced]"
                  style={{ width: `${(r.value / max) * 100}%` }}
                />
              </div>
              <span className="text-muted-foreground shrink-0 text-xs tabular-nums">{r.meta}</span>
            </div>
          </>
        );
        return (
          <li key={r.key}>
            {r.to ? (
              <Link to={r.to} className="-mx-2 block rounded-lg px-2 py-1 hover:bg-gray-50 dark:hover:bg-white/5">
                {inner}
              </Link>
            ) : (
              <div className="py-1">{inner}</div>
            )}
          </li>
        );
      })}
    </ol>
  );
}

export default function AdminIndexPage({ loaderData }: Route.ComponentProps) {
  const data = loaderData as unknown as DashboardData;
  const navigate = useNavigate();
  const navigation = useNavigation();
  const loading = navigation.state === 'loading' && navigation.location?.pathname === '/admin';
  const { kpis, queue } = data;
  const periodLabel = `${data.period} ngày qua`;
  const prevLabel = `${data.period} ngày trước đó`;

  const queueItems = [
    {
      key: 'orders',
      label: 'Đơn hàng chờ xác nhận',
      count: queue.pendingOrders,
      to: '/admin/orders?status=PENDING',
      icon: ShoppingBag,
    },
    { key: 'topups', label: 'Yêu cầu nạp ví chờ duyệt', count: queue.pendingTopups, to: '/admin/wallet-topups', icon: Wallet },
    { key: 'deliveries', label: 'Đơn giao thẻ chờ xử lý', count: queue.pendingDeliveries, to: '/admin/deliveries', icon: Truck },
    { key: 'grading', label: 'Hồ sơ thẩm định chờ xử lý', count: queue.pendingGrading, to: '/admin/grading', icon: ClipboardCheck },
    { key: 'stock', label: 'Sản phẩm sắp hết hàng', count: queue.lowStock, to: '/admin/products', icon: Package },
  ];
  const queueTotal = queueItems.reduce((s, q) => s + q.count, 0);

  return (
    <div className="space-y-6">
      {/* Header + quick actions */}
      <div className="border-line flex flex-col justify-between gap-4 rounded-2xl border bg-white p-5 shadow-xs lg:flex-row lg:items-center dark:border-white/10 dark:bg-[#171c22]">
        <div>
          <h1 className="text-xl font-black tracking-tight dark:text-white">Điều hành cửa hàng</h1>
          <p className="text-muted-foreground text-sm">Doanh thu, đơn hàng và việc cần làm — số liệu thật từ hệ thống.</p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <Button
            type="button"
            onClick={() => navigate('/admin/products/new')}
            className="bg-brand hover:bg-brand-dark cursor-pointer rounded-xl font-bold text-white"
          >
            <Plus className="mr-1.5 h-4 w-4" /> Thêm sản phẩm
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => navigate('/admin/orders')}
            className="cursor-pointer rounded-xl font-bold"
          >
            <ShoppingBag className="mr-1.5 h-4 w-4" /> Duyệt đơn hàng
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => navigate('/admin/settings')}
            className="cursor-pointer rounded-xl font-bold"
          >
            <Settings className="mr-1.5 h-4 w-4" /> Cài đặt
          </Button>
          <Button type="button" variant="ghost" asChild className="rounded-xl font-bold">
            <a href="/" target="_blank" rel="noreferrer">
              <ExternalLink className="mr-1.5 h-4 w-4" /> Mở web
            </a>
          </Button>
        </div>
      </div>

      {/* Period filter — one row above everything it filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          className="border-line inline-flex rounded-xl border bg-white p-1 shadow-xs dark:border-white/10 dark:bg-[#171c22]"
          role="group"
          aria-label="Khoảng thời gian"
        >
          {DASHBOARD_PERIODS.map((p) => (
            <Link
              key={p}
              to={`?period=${p}`}
              preventScrollReset
              aria-current={data.period === p ? 'true' : undefined}
              className={`rounded-lg px-3.5 py-1.5 text-sm font-bold transition-colors ${
                data.period === p
                  ? 'bg-vca-900 dark:text-vca-950 text-white dark:bg-white'
                  : 'text-muted-foreground hover:text-gray-900 dark:hover:text-white'
              }`}
            >
              {p} ngày
            </Link>
          ))}
        </div>
        <p className="text-muted-foreground text-xs">
          Từ {formatDayMonth(data.range.start)} đến {formatDayMonth(data.range.end - 1)} · so với {prevLabel} · cập nhật lúc{' '}
          {formatTime(data.generatedAt)}
          {loading && <RefreshCw className="ml-1.5 inline h-3 w-3 animate-spin" aria-label="Đang tải" />}
        </p>
      </div>

      <div className={`space-y-6 transition-opacity ${loading ? 'pointer-events-none opacity-60' : ''}`} aria-busy={loading}>
        {/* KPI row */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6">
          <KpiCard
            label="Doanh thu bán hàng"
            icon={<CircleDollarSign className="h-4 w-4" />}
            value={formatVnd(kpis.sales.current)}
            change={kpis.sales.change}
            previousLabel="Kỳ trước"
            previousValue={formatVnd(kpis.sales.previous)}
            hint="Đơn hàng không tính đơn hủy / hoàn"
            to="/admin/orders"
          />
          <KpiCard
            label="Tiền nạp ví đã duyệt"
            icon={<Wallet className="h-4 w-4" />}
            value={formatVnd(kpis.topups.current)}
            change={kpis.topups.change}
            previousLabel="Kỳ trước"
            previousValue={formatVnd(kpis.topups.previous)}
            hint="Tiền khách nạp vào ví (chưa phải doanh thu)"
            to="/admin/wallet-topups"
          />
          <KpiCard
            label="Doanh thu túi mù"
            icon={<Gift className="h-4 w-4" />}
            value={formatVnd(kpis.mystery.current)}
            change={kpis.mystery.change}
            previousLabel="Kỳ trước"
            previousValue={formatVnd(kpis.mystery.previous)}
            hint={`${formatNumber(data.totals.pulls)} lượt mở túi`}
            to="/admin/mystery-packs"
          />
          <KpiCard
            label="Số đơn hàng"
            icon={<Receipt className="h-4 w-4" />}
            value={formatNumber(kpis.orders.current)}
            change={kpis.orders.change}
            previousLabel="Kỳ trước"
            previousValue={formatNumber(kpis.orders.previous)}
            to="/admin/orders"
          />
          <KpiCard
            label="Giá trị đơn trung bình"
            icon={<ShoppingBag className="h-4 w-4" />}
            value={formatVnd(kpis.aov.current)}
            change={kpis.aov.change}
            previousLabel="Kỳ trước"
            previousValue={formatVnd(kpis.aov.previous)}
            to="/admin/orders"
          />
          <KpiCard
            label="Khách hàng mới"
            icon={<UserPlus className="h-4 w-4" />}
            value={formatNumber(kpis.customers.current)}
            change={kpis.customers.change}
            previousLabel="Kỳ trước"
            previousValue={formatNumber(kpis.customers.previous)}
            hint="Tài khoản khách đăng ký mới"
            to="/admin/users"
          />
        </div>

        {/* Revenue over time + action queue */}
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
          <Card
            className="xl:col-span-2"
            title="Doanh thu theo nguồn"
            subtitle={
              data.period > 31
                ? 'Theo tuần · bán hàng, túi mù và phí dịch vụ (thẩm định, giao thẻ)'
                : 'Theo ngày · bán hàng, túi mù và phí dịch vụ (thẩm định, giao thẻ)'
            }
          >
            <RevenueChart data={data.revenueSeries} periodLabel={periodLabel} />
          </Card>

          <Card title="Việc cần xử lý" subtitle="Cập nhật theo thời gian thực, không phụ thuộc khoảng thời gian">
            {queueTotal === 0 ? (
              <div className="text-muted-foreground flex flex-col items-center justify-center py-10 text-center text-sm">
                <CheckCircle2 className="mb-2 h-8 w-8 text-emerald-500" />
                Không có việc cần xử lý. Mọi thứ đã được giải quyết.
              </div>
            ) : (
              <ul className="space-y-1.5">
                {queueItems.map((q) => {
                  const Icon = q.icon;
                  return (
                    <li key={q.key}>
                      <Link
                        to={q.to}
                        className={`flex items-center justify-between rounded-xl border px-3.5 py-3 transition-colors hover:bg-gray-50 dark:border-white/10 dark:hover:bg-white/5 ${
                          q.count > 0 ? 'border-line' : 'border-transparent opacity-60'
                        }`}
                      >
                        <span className="flex items-center gap-3 text-sm font-semibold text-gray-900 dark:text-white">
                          <Icon className="text-muted-foreground h-4 w-4" />
                          {q.label}
                        </span>
                        <span
                          className={`min-w-7 rounded-full px-2 py-0.5 text-center text-xs font-bold tabular-nums ${
                            q.count > 0 ? 'bg-ruby-500 text-white' : 'text-muted-foreground bg-gray-100 dark:bg-white/10'
                          }`}
                        >
                          {q.count}
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
        </div>

        {/* Orders by status + top products + top packs */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2 xl:grid-cols-3">
          <Card title="Đơn hàng theo trạng thái" subtitle={`Đơn tạo trong ${periodLabel}`} action={<SeeAll to="/admin/orders" />}>
            <OrderStatusChart rows={data.ordersByStatus} periodLabel={periodLabel} />
          </Card>

          <Card title="Sản phẩm bán chạy" subtitle={`Theo doanh thu, ${periodLabel}`} action={<SeeAll to="/admin/products" />}>
            <RankList
              empty={`Chưa bán được sản phẩm nào trong ${periodLabel}.`}
              rows={data.topProducts.map((p) => ({
                key: p.productId ?? p.name,
                name: p.name,
                value: p.revenue,
                valueText: formatVnd(p.revenue),
                meta: `${formatNumber(p.quantity)} đã bán`,
                to: p.productId ? `/admin/products/${p.productId}/edit` : undefined,
              }))}
            />
          </Card>

          <Card
            title="Túi mù hiệu quả nhất"
            subtitle={`Theo doanh thu, ${periodLabel}`}
            action={<SeeAll to="/admin/mystery-packs" />}
          >
            <RankList
              empty={`Chưa có lượt mở túi mù nào trong ${periodLabel}.`}
              rows={data.topPacks.map((p) => ({
                key: p.packId,
                name: p.name ?? 'Túi đã xóa',
                value: p.revenue,
                valueText: formatVnd(p.revenue),
                meta: `${formatNumber(p.pulls)} lượt · còn ${formatNumber(p.remainingStock ?? 0)}`,
                to: `/admin/mystery-packs/${p.packId}`,
              }))}
            />
          </Card>
        </div>

        {/* Recent orders + low stock */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <Card title="Đơn hàng mới nhất" action={<SeeAll to="/admin/orders" />}>
            {data.recentOrders.length === 0 ? (
              <div className="text-muted-foreground py-10 text-center text-sm">Chưa có đơn hàng nào.</div>
            ) : (
              <div className="-mx-5 divide-y dark:divide-white/10">
                {data.recentOrders.map((order) => (
                  <Link
                    key={order.id}
                    to="/admin/orders"
                    className="flex items-center justify-between px-5 py-3 transition-colors hover:bg-gray-50 dark:hover:bg-white/5"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-bold dark:text-white">#{order.orderNumber}</div>
                      <div className="text-muted-foreground truncate text-xs">
                        {order.customerName} · {formatDayMonth(new Date(order.createdAt).getTime())}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-3">
                      <span className="text-sm font-bold text-gray-900 tabular-nums dark:text-white">{formatVnd(order.total)}</span>
                      <StatusBadge
                        status={order.status}
                        label={ORDER_STATUS_LABELS[order.status] ?? order.status}
                        tone={ORDER_STATUS_TONES[order.status] ?? 'neutral'}
                      />
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </Card>

          <Card
            title="Cần nhập thêm hàng"
            subtitle="Sản phẩm đang bán còn từ 5 trở xuống"
            action={<SeeAll to="/admin/products">Quản lý kho →</SeeAll>}
          >
            {data.lowStock.length === 0 ? (
              <div className="text-muted-foreground py-10 text-center text-sm">Tồn kho các sản phẩm đang ở mức an toàn.</div>
            ) : (
              <div className="-mx-5 divide-y dark:divide-white/10">
                {data.lowStock.map((p) => (
                  <Link
                    key={p.id}
                    to={`/admin/products/${p.id}/edit`}
                    className="flex items-center justify-between px-5 py-3 transition-colors hover:bg-gray-50 dark:hover:bg-white/5"
                  >
                    <div className="min-w-0 pr-4">
                      <div className="truncate text-sm font-bold dark:text-white">{p.name}</div>
                      <div className="text-muted-foreground text-xs">{formatVnd(p.price)}</div>
                    </div>
                    <span
                      className={`inline-flex shrink-0 items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-bold ${
                        p.stock <= 0
                          ? 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-300'
                          : 'bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300'
                      }`}
                    >
                      <AlertTriangle className="h-3 w-3" />
                      {p.stock <= 0 ? 'Hết hàng' : `Còn ${p.stock}`}
                    </span>
                  </Link>
                ))}
              </div>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}

export function ErrorBoundary() {
  const error = useRouteError();
  console.error(error);
  return (
    <div className="border-line flex flex-col items-center justify-center rounded-2xl border bg-white p-10 text-center dark:border-white/10 dark:bg-[#171c22]">
      <AlertTriangle className="text-ruby-500 mb-3 h-8 w-8" />
      <h2 className="text-base font-bold dark:text-white">Không tải được số liệu tổng quan</h2>
      <p className="text-muted-foreground mt-1 text-sm">Có lỗi khi lấy dữ liệu. Vui lòng thử tải lại trang.</p>
      <Button type="button" variant="outline" onClick={() => window.location.reload()} className="mt-4 rounded-xl font-bold">
        <RefreshCw className="mr-1.5 h-4 w-4" /> Tải lại
      </Button>
    </div>
  );
}
