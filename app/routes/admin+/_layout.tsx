import type { ShouldRevalidateFunctionArgs } from 'react-router';
import type { Route } from './+types/_layout';
import type { ActionQueue } from '~/.server/services/dashboard.service';
import { useState } from 'react';
import { Link, NavLink, Outlet, useLoaderData, useLocation } from 'react-router';
import {
  Bell,
  CheckCircle2,
  ChevronRight,
  ClipboardCheck,
  ExternalLink,
  FileText,
  FolderTree,
  Gift,
  History,
  KeyRound,
  Landmark,
  LayoutDashboard,
  LogOut,
  Package,
  PenLine,
  Search,
  ServerCog,
  Settings,
  ShieldCheck,
  ShoppingCart,
  Tag,
  Truck,
  Users,
  Wallet,
} from 'lucide-react';
import { canOpen, getAdminAccess } from '~/.server/admin-access';
import { getDb } from '~/.server/db';
import { requireAdminSession } from '~/.server/guard';
import { cached } from '~/.server/isolate-cache';
import { getActionQueue } from '~/.server/services/dashboard.service';
import { RouteError } from '~/components/RouteError';
import { Avatar, AvatarFallback } from '~/components/ui/avatar';
import { Button } from '~/components/ui/button';
import { ModeToggle } from '~/components/ui/mode-toggle';
import { Popover, PopoverContent, PopoverTrigger } from '~/components/ui/popover';
import { roleLabel } from '~/lib/roles';
import { logout } from '~/lib/store';

type BadgeKey = keyof ActionQueue;
type MenuItem = { to: string; label: string; icon: typeof Bell; end?: boolean; badge?: BadgeKey };

/**
 * Sidebar menu. Visibility is decided per item by canOpen() (~/.server/admin-access) in the loader;
 * groups with no visible item are hidden. System items (config, audit logs) only open for superadmin.
 */
const MENU: { title: string; items: MenuItem[] }[] = [
  {
    title: 'Kinh doanh',
    items: [
      { to: '/admin', label: 'Tổng quan', icon: LayoutDashboard, end: true },
      { to: '/admin/orders', label: 'Đơn hàng', icon: ShoppingCart, badge: 'pendingOrders' },
      { to: '/admin/products', label: 'Sản phẩm', icon: Package, badge: 'lowStock' },
      { to: '/admin/categories', label: 'Danh mục', icon: FolderTree },
      { to: '/admin/badges', label: 'Nhãn nổi bật', icon: Tag },
    ],
  },
  {
    title: 'Ví & Túi mù',
    items: [
      { to: '/admin/mystery-packs', label: 'Túi mù', icon: Gift },
      { to: '/admin/deliveries', label: 'Đơn giao thẻ', icon: Truck, badge: 'pendingDeliveries' },
      { to: '/admin/wallet-topups', label: 'Duyệt nạp ví', icon: Wallet, badge: 'pendingTopups' },
    ],
  },
  {
    title: 'Thẩm định',
    items: [
      { to: '/admin/grading', label: 'Hồ sơ thẩm định', icon: Search, badge: 'pendingGrading' },
      { to: '/admin/certificates', label: 'Chứng nhận', icon: ShieldCheck },
    ],
  },
  {
    title: 'Nội dung & Cấu hình',
    items: [
      { to: '/admin/content', label: 'Nội dung website', icon: PenLine },
      { to: '/admin/blog', label: 'Bài viết', icon: FileText },
      { to: '/admin/payment-accounts', label: 'Thanh toán VietQR', icon: Landmark },
      { to: '/admin/settings', label: 'Cài đặt chung', icon: Settings },
      { to: '/admin/users', label: 'Người dùng', icon: Users },
      { to: '/admin/roles', label: 'Vai trò & RBAC', icon: KeyRound },
    ],
  },
  {
    title: 'Hệ thống',
    items: [
      { to: '/admin/system', label: 'Cấu hình hệ thống', icon: ServerCog },
      { to: '/admin/audit-logs', label: 'Nhật ký hệ thống', icon: History },
    ],
  },
];

/** Bell panel entries, in priority order. */
const ALERTS: { key: BadgeKey; label: string; to: string; icon: typeof Bell }[] = [
  { key: 'pendingOrders', label: 'Đơn hàng chờ xác nhận', to: '/admin/orders?status=PENDING', icon: ShoppingCart },
  { key: 'pendingTopups', label: 'Nạp ví chờ duyệt', to: '/admin/wallet-topups', icon: Wallet },
  { key: 'pendingDeliveries', label: 'Đơn giao thẻ chờ xử lý', to: '/admin/deliveries', icon: Truck },
  { key: 'pendingGrading', label: 'Hồ sơ thẩm định chờ xử lý', to: '/admin/grading', icon: ClipboardCheck },
  { key: 'lowStock', label: 'Sản phẩm sắp hết hàng', to: '/admin/products', icon: Package },
];

// Layout loader only guards the layout itself; every child admin loader calls requireAdminSession too.
/**
 * Filtering, searching or paging inside one admin page only changes the page's own data:
 * skip re-running the layout (session + menu + counters). Any form submit or page change still reloads it.
 */
export function shouldRevalidate({ currentUrl, nextUrl, formMethod, defaultShouldRevalidate }: ShouldRevalidateFunctionArgs) {
  if (formMethod && formMethod.toUpperCase() !== 'GET') return defaultShouldRevalidate;
  if (currentUrl.pathname === nextUrl.pathname && currentUrl.search !== nextUrl.search) return false;
  return defaultShouldRevalidate;
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const { user, headers } = await requireAdminSession(request, context);
  const db = getDb(context);
  // Menu visibility only (pages/APIs enforce on their own) — access comes from the DB, not the JWT.
  const [access, queue] = await Promise.all([
    getAdminAccess(db, user.id),
    // The layout loader reruns on every admin click: share the 5 counters for 20s per isolate.
    cached('admin:action-queue', 20_000, () => getActionQueue(db)),
  ]);
  const visiblePaths = MENU.flatMap((g) => g.items.map((i) => i.to)).filter((to) => canOpen(access, to));
  // Bell alerts only for sections this account can open.
  const alerts = ALERTS.filter((a) => canOpen(access, a.to.split('?')[0])).map((a) => ({
    key: a.key,
    count: queue[a.key],
  }));

  return Response.json(
    {
      adminName: user.email,
      adminRole: access.role ?? user.role,
      allowedPrefixes: access.allowedPrefixes,
      visiblePaths,
      queue,
      alerts,
    },
    headers ? { headers } : undefined,
  );
}

const ROUTE_TITLES: [string, string][] = [
  ['/admin/products/new', 'Thêm sản phẩm mới'],
  ['/admin/products', 'Quản lý Sản phẩm'],
  ['/admin/categories', 'Danh mục Sản phẩm'],
  ['/admin/badges', 'Nhãn nổi bật'],
  ['/admin/orders', 'Quản lý Đơn hàng'],
  ['/admin/payment-accounts', 'Tài khoản nhận tiền VietQR'],
  ['/admin/wallet-topups', 'Duyệt nạp ví'],
  ['/admin/mystery-packs', 'Túi mù (Mystery Pack)'],
  ['/admin/deliveries', 'Đơn giao thẻ'],
  ['/admin/users', 'Quản lý Người dùng'],
  ['/admin/roles', 'Vai trò & Phân quyền RBAC'],
  ['/admin/audit-logs', 'Nhật ký Hệ thống'],
  ['/admin/grading', 'Hồ sơ Thẩm định'],
  ['/admin/certificates', 'Quản lý Chứng nhận'],
  ['/admin/blog', 'Bài viết & Tin tức'],
  ['/admin/settings', 'Cài đặt chung'],
  ['/admin/content', 'Nội dung website'],
  ['/admin/system', 'Cấu hình hệ thống'],
  ['/admin', 'Tổng quan Kinh doanh'],
];

function AlertBell({ alerts }: { alerts: { key: BadgeKey; count: number }[] }) {
  const [open, setOpen] = useState(false);
  const total = alerts.reduce((s, a) => s + a.count, 0);
  const counts = new Map(alerts.map((a) => [a.key, a.count]));
  const active = ALERTS.filter((def) => (counts.get(def.key) ?? 0) > 0);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="icon"
          aria-label={total > 0 ? `Việc cần xử lý: ${total}` : 'Việc cần xử lý: không có'}
          data-testid="admin-alert-bell"
          className="border-line relative h-10 w-10 cursor-pointer rounded-xl dark:border-white/10"
        >
          <Bell className="h-4 w-4" />
          {total > 0 && (
            <span className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-bold text-white tabular-nums">
              {total > 99 ? '99+' : total}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" sideOffset={8} className="w-[340px] rounded-2xl p-0">
        <div className="border-line flex items-center justify-between border-b px-4 py-3 dark:border-white/10">
          <span className="text-sm font-bold text-gray-900 dark:text-white">Việc cần xử lý</span>
          {total > 0 && <span className="text-muted-foreground text-xs font-semibold">{total} việc</span>}
        </div>
        {active.length === 0 ? (
          <div className="text-muted-foreground flex flex-col items-center px-4 py-8 text-center text-sm">
            <CheckCircle2 className="mb-2 h-7 w-7 text-emerald-500" />
            Không có việc cần xử lý
          </div>
        ) : (
          <ul className="p-1.5">
            {active.map((r) => {
              const Icon = r.icon;
              return (
                <li key={r.key}>
                  <Link
                    to={r.to}
                    onClick={() => setOpen(false)}
                    className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition-colors hover:bg-gray-50 dark:hover:bg-white/5"
                  >
                    <span className="bg-ruby-50 text-ruby-600 dark:bg-ruby-500/15 dark:text-ruby-300 grid h-8 w-8 shrink-0 place-items-center rounded-lg">
                      <Icon className="h-4 w-4" />
                    </span>
                    <span className="flex-1 font-semibold text-gray-900 dark:text-white">{r.label}</span>
                    <span className="bg-ruby-500 rounded-full px-2 py-0.5 text-xs font-bold text-white tabular-nums">
                      {counts.get(r.key)}
                    </span>
                    <ChevronRight className="text-muted-foreground h-4 w-4" />
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </PopoverContent>
    </Popover>
  );
}

export default function AdminLayout() {
  const { adminName, adminRole, visiblePaths, queue, alerts } = useLoaderData() as {
    adminName: string;
    adminRole: string | null;
    allowedPrefixes: string[];
    visiblePaths: string[];
    queue: ActionQueue;
    alerts: { key: BadgeKey; count: number }[];
  };
  const location = useLocation();

  const pageTitle =
    ROUTE_TITLES.find(([prefix]) =>
      prefix === '/admin' ? location.pathname === '/admin' : location.pathname.startsWith(prefix),
    )?.[1] ?? 'Bảng điều khiển';

  const handleLogout = async () => {
    await fetch('/logout', { method: 'POST' });
    logout();
    window.location.href = '/login';
  };

  const visible = new Set(visiblePaths);
  const groups = MENU.map((g) => ({ ...g, items: g.items.filter((i) => visible.has(i.to)) })).filter((g) => g.items.length > 0);

  return (
    <div className="admin-shell fixed inset-0 flex overflow-hidden bg-[#f5f6fa] dark:bg-[#070d1c]">
      {/* Sidebar */}
      <aside className="bg-vca-950 hidden h-screen w-[264px] shrink-0 flex-col text-white md:flex">
        <div className="flex h-[72px] items-center border-b border-white/10 px-6">
          <Link to="/admin" className="flex items-center gap-3">
            <span className="grid h-9 shrink-0 place-items-center overflow-hidden rounded-lg bg-white px-1">
              <img src="/logo-vca-mark.png" alt="VCA TCG" className="h-7 w-auto object-contain" />
            </span>
            <div>
              <div className="text-sm leading-tight font-black tracking-[0.7px]">VCA TCG</div>
              <span className="text-gold-300 mt-[1px] block text-[9px] font-bold tracking-[0.5px]">BUSINESS COCKPIT</span>
            </div>
          </Link>
        </div>

        <nav className="custom-scrollbar flex-1 space-y-5 overflow-y-auto p-4">
          {groups.map((group) => (
            <div key={group.title}>
              <div className="mb-1.5 px-3 text-[10px] font-extrabold tracking-wider text-gray-500 uppercase">{group.title}</div>
              <div className="space-y-1">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const badge = item.badge ? queue[item.badge] : 0;
                  return (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      end={item.end}
                      className={({ isActive }) =>
                        `flex items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-semibold transition-colors ${
                          isActive
                            ? 'bg-white/10 text-white shadow-[inset_3px_0_0_#d42735]'
                            : 'text-gray-300 hover:bg-white/5 hover:text-white'
                        }`
                      }
                    >
                      <span className="flex items-center gap-3">
                        <Icon className="h-4 w-4 shrink-0" />
                        {item.label}
                      </span>
                      {badge > 0 && (
                        <span className="bg-ruby-500 rounded-full px-2 py-0.5 text-[11px] font-bold text-white">{badge}</span>
                      )}
                    </NavLink>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className="border-t border-white/10 p-4">
          <div className="mb-3 flex items-center gap-3 px-2">
            <Avatar className="h-9 w-9">
              <AvatarFallback className="bg-vca-500 text-xs font-bold text-white">
                {adminName.substring(0, 2).toUpperCase()}
              </AvatarFallback>
            </Avatar>
            <div className="min-w-0">
              <div className="truncate text-sm font-bold text-white">{adminName}</div>
              <div className="text-xs text-gray-400">{roleLabel(adminRole)}</div>
            </div>
          </div>
          <Button
            type="button"
            variant="ghost"
            onClick={handleLogout}
            className="w-full justify-start gap-3 rounded-xl px-3 py-2 text-sm font-bold text-red-400 hover:bg-red-500/10 hover:text-red-300"
          >
            <LogOut className="h-4 w-4" /> Đăng xuất
          </Button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex h-screen min-w-0 flex-1 flex-col overflow-hidden">
        <header className="border-line dark:bg-vca-950 flex h-[72px] shrink-0 items-center justify-between border-b bg-white px-6 shadow-xs dark:border-white/10">
          <div className="flex min-w-0 items-center gap-3">
            <h2 className="truncate text-lg font-extrabold tracking-tight text-gray-900 dark:text-white">{pageTitle}</h2>
          </div>
          <div className="flex items-center gap-3">
            <Button asChild className="bg-brand hover:bg-brand-dark h-10 rounded-xl px-4 font-bold text-white">
              <a href="/" target="_blank" rel="noopener noreferrer" aria-label="Xem cửa hàng (mở tab mới)">
                <ExternalLink className="h-4 w-4 sm:mr-1.5" />
                <span className="hidden sm:inline">Xem cửa hàng</span>
              </a>
            </Button>
            <ModeToggle />
            <AlertBell alerts={alerts} />
          </div>
        </header>

        <main className="flex-1 overflow-y-auto p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

export function ErrorBoundary() {
  return <RouteError homeHref="/admin" homeLabel="Về trang quản trị" />;
}
