import type { SiteSettings } from '~/.server/services/settings.service';
import type { Notification } from '~/models';
import { useEffect, useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router';
import {
  Bell,
  Check,
  Gift,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  Search,
  ShoppingCart,
  Truck,
  User,
  Wallet,
} from 'lucide-react';
import { toast } from 'sonner';
import { useSnapshot } from 'valtio';
import { AppTooltip } from '~/components/ui/app-tooltip';
import { Badge } from '~/components/ui/badge';
import { Button } from '~/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '~/components/ui/dropdown-menu';
import { ModeToggle } from '~/components/ui/mode-toggle';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from '~/components/ui/sheet';
import { UserAvatar } from '~/components/ui/user-avatar';
import { Garland, SantaHat } from '~/components/xmas/decor';
import { http } from '~/lib/http';
import { isAdminRole, roleLabel } from '~/lib/roles';
import { logout, store } from '~/lib/store';
import { cn } from '~/lib/utils';
import { GlobalSearchDialog } from './GlobalSearchDialog';
import { WalletChip } from './WalletChip';

interface HeaderProps {
  settings?: SiteSettings;
  xmas?: boolean;
}

const NAV_LINKS = [
  { to: '/', label: 'Túi mù' },
  { to: '/products', label: 'Cửa hàng' },
  { to: '/grading', label: 'Thẩm định' },
  { to: '/graded-cards', label: 'Thẻ đã kiểm định' },
  { to: '/verify', label: 'Tra cứu' },
  { to: '/blog', label: 'Bài viết' },
];

const COLLECTION_LINK = { to: '/account/collection', label: 'Bộ sưu tập' };

export function Header({ settings, xmas = false }: HeaderProps) {
  const snap = useSnapshot(store);
  const navigate = useNavigate();

  const brandName = settings?.site?.name || 'VCA TCG';
  const logoUrl = settings?.site?.logoUrl;
  const tagline = settings?.site?.tagline || 'Mystery Card Club · Sưu tầm thẻ Pokémon TCG';

  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);

  // Fetch notifications for logged-in user
  const fetchNotifications = async () => {
    if (!snap.user) return;
    try {
      const res = await http.get<{ notifications: Notification[]; unreadCount: number }>('/api/notifications');
      if (res.data) {
        setNotifications(res.data.notifications || []);
        setUnreadCount(res.data.unreadCount || 0);
      }
    } catch {
      // Ignored if unauthenticated or error
    }
  };

  useEffect(() => {
    if (!snap.user) return;

    fetchNotifications();

    let intervalId: ReturnType<typeof setInterval> | null = null;

    const startPolling = () => {
      if (!intervalId) {
        intervalId = setInterval(fetchNotifications, 60000); // Poll >= 60s
      }
    };

    const stopPolling = () => {
      if (intervalId) {
        clearInterval(intervalId);
        intervalId = null;
      }
    };

    const handleVisibilityChange = () => {
      if (document.hidden) {
        stopPolling();
      } else {
        fetchNotifications();
        startPolling();
      }
    };

    if (typeof document !== 'undefined' && !document.hidden) {
      startPolling();
    }

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilityChange);
    }

    return () => {
      stopPolling();
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityChange);
      }
    };
  }, [snap.user]);

  const handleMarkAllRead = async () => {
    try {
      await http.post('/api/notifications/read-all');
      setNotifications((prev) => prev.map((n) => ({ ...n, readAt: new Date() })));
      setUnreadCount(0);
      toast.success('Đã đánh dấu tất cả là đã đọc');
    } catch {
      toast.error('Không thể cập nhật thông báo');
    }
  };

  const handleMarkRead = async (id: string, linkUrl?: string | null) => {
    try {
      await http.patch(`/api/notifications/${id}/read`);
      setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, readAt: new Date() } : n)));
      setUnreadCount((prev) => Math.max(0, prev - 1));
      if (linkUrl) {
        navigate(linkUrl);
      }
    } catch {
      // ignore
    }
  };

  const handleLogout = async () => {
    await fetch('/logout', { method: 'POST' });
    logout();
    toast.success('Đã đăng xuất thành công');
    navigate('/');
  };

  // The session lives in localStorage, so the server always renders the guest header.
  // Render the signed-in header only after mount to keep hydration consistent.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const user = mounted ? snap.user : null;
  // Collectors get a direct way back to the cards they've pulled.
  // Feature flags (superadmin system page): a switched-off area leaves the menu entirely.
  const shopOn = settings?.features?.shop ?? true;
  const gradingOn = settings?.features?.grading ?? true;
  const enabledLinks = NAV_LINKS.filter((l) => (l.to === '/products' ? shopOn : l.to === '/grading' ? gradingOn : true));
  const navLinks =
    user && !isAdminRole(user.role) ? [...enabledLinks.slice(0, 1), COLLECTION_LINK, ...enabledLinks.slice(1)] : enabledLinks;
  const topbar = settings?.content?.topbarRight ?? ['Tỷ lệ công khai theo từng thẻ', 'Giao thẻ thật toàn quốc'];

  const cartItemCount = mounted ? snap.cart.reduce((total, item) => total + item.quantity, 0) : 0;
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <>
      <div className="bg-vca-950 text-gold-200/90 hidden h-9 items-center text-[11.5px] md:flex">
        <div className="mx-auto flex w-full max-w-[1880px] items-center justify-between gap-5 px-4 sm:px-6 lg:px-8 2xl:px-10">
          <span className="tracking-[0.06em]">
            <b className="text-gold-300 font-semibold">{brandName}</b>
            <span className="mx-2 text-white/25">/</span>
            {tagline}
          </span>
          <span className="flex items-center gap-4 text-white/60">
            <span>{topbar[0]}</span>
            <span className="h-3 w-px bg-white/15" />
            <span>{topbar[1]}</span>
          </span>
        </div>
      </div>
      <header className="border-vca-900/[0.07] sticky top-0 z-50 border-b bg-white dark:border-white/10 dark:bg-[#0b1324]">
        {/* Logo hard left, actions hard right. Up to 1800px the menu sits centred between them (equal gaps);
            from 1800px a 1fr·auto·1fr grid puts it on the page centre. */}
        <div className="mx-auto flex h-[74px] w-full max-w-[1880px] items-center gap-2 px-3 min-[1800px]:grid min-[1800px]:grid-cols-[1fr_auto_1fr] sm:gap-4 sm:px-6 lg:px-8 2xl:px-10">
          <div className="flex shrink-0 items-center gap-2 justify-self-start sm:gap-3">
            <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
              <SheetTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="text-vca-900 -ml-2 h-10 w-10 xl:hidden dark:text-white"
                  aria-label="Mở menu"
                >
                  <Menu className="h-5 w-5" strokeWidth={1.75} />
                </Button>
              </SheetTrigger>
              <SheetContent side="left" className="bg-ivory w-[300px] p-0 dark:bg-[#0b1324]">
                <SheetHeader className="border-vca-900/10 border-b px-5 py-4">
                  <SheetTitle className="font-display text-vca-900 text-xl dark:text-white">{brandName}</SheetTitle>
                  <SheetDescription className="text-xs">{tagline}</SheetDescription>
                </SheetHeader>
                <nav className="flex flex-col p-2" aria-label="Menu chính">
                  {navLinks.map((link) => (
                    <NavLink
                      key={link.to}
                      to={link.to}
                      end={link.to === '/'}
                      onClick={() => setMenuOpen(false)}
                      className={({ isActive }) =>
                        cn(
                          'rounded-lg px-4 py-3 text-[15px] font-medium transition-colors',
                          isActive
                            ? 'bg-vca-900 text-white'
                            : 'text-vca-950 hover:bg-vca-50 dark:text-gray-200 dark:hover:bg-white/5',
                        )
                      }
                    >
                      {link.label}
                    </NavLink>
                  ))}
                </nav>
              </SheetContent>
            </Sheet>

            <Link to="/" className="group flex shrink-0 items-center gap-3" aria-label={brandName + ' — trang chủ'}>
              <span className="relative">
                <span className="ring-vca-900/10 grid h-11 place-items-center rounded-[10px] bg-white px-2 shadow-[0_1px_0_rgba(13,33,73,0.06),0_8px_20px_-8px_rgba(13,33,73,0.35)] ring-1">
                  <img src={logoUrl || '/logo-vca-mark.png'} alt="" className="h-[30px] w-auto object-contain" />
                </span>
                {xmas && (
                  <SantaHat className="absolute -top-[19px] -left-[16px] h-[32px] w-[40px] -rotate-[20deg] drop-shadow-sm" />
                )}
              </span>
              {/* Brand words: room for them below xl (menu collapsed) and on wide screens. */}
              <span className="3xl:block hidden sm:block xl:hidden">
                <span className="font-display text-vca-900 block text-[21px] leading-none font-semibold tracking-[0.02em] dark:text-white">
                  {brandName}
                </span>
                <span className="text-gold-600 dark:text-gold-300 mt-1.5 block text-[9.5px] font-semibold tracking-[0.26em]">
                  MYSTERY CARD CLUB
                </span>
              </span>
            </Link>
          </div>

          <nav
            className="hidden min-w-0 flex-1 items-center justify-center gap-0.5 min-[1800px]:justify-self-center xl:flex xl:gap-1"
            aria-label="Menu chính"
          >
            {navLinks.map((link) => (
              <NavLink
                key={link.to}
                to={link.to}
                end={link.to === '/'}
                className={({ isActive }) =>
                  cn(
                    'relative px-1.5 py-2 text-[11.5px] font-semibold tracking-[0.04em] whitespace-nowrap uppercase transition-colors xl:px-2 xl:text-[12px] xl:tracking-[0.06em] 2xl:px-3 2xl:text-[12.5px] 2xl:tracking-[0.06em]',
                    'after:bg-ruby-500 after:absolute after:right-2 after:bottom-0 after:left-2 after:h-[2px] after:origin-left after:rounded-full after:transition-transform after:duration-300',
                    isActive
                      ? 'text-vca-900 after:scale-x-100 dark:text-white'
                      : 'hover:text-vca-900 text-[#4d5872] after:scale-x-0 hover:after:scale-x-100 dark:text-gray-300 dark:hover:text-white',
                  )
                }
              >
                {link.label}
              </NavLink>
            ))}
          </nav>

          <div className="ml-auto flex shrink-0 items-center gap-1.5 justify-self-end sm:gap-2">
            <div className="border-vca-900/10 hidden items-center gap-0.5 rounded-full border bg-white p-1 shadow-[0_1px_2px_rgba(13,33,73,0.05)] sm:flex dark:border-white/10 dark:bg-white/[0.03]">
              <div className="hidden md:block">
                <GlobalSearchDialog />
              </div>
              <ModeToggle />
            </div>
            {user ? (
              <>
                {isAdminRole(user.role) ? (
                  <Button variant="outline" size="sm" asChild className="border-line hidden h-10 rounded-xl sm:flex">
                    <Link to="/admin">
                      <LayoutDashboard className="mr-2 h-4 w-4" />
                      Bảng điều khiển
                    </Link>
                  </Button>
                ) : (
                  <>
                    <WalletChip />
                    <DropdownMenu>
                      <AppTooltip content={unreadCount > 0 ? `${unreadCount} thông báo chưa đọc` : 'Thông báo'} side="bottom">
                        <DropdownMenuTrigger asChild>
                          <Button
                            variant="outline"
                            size="icon"
                            aria-label="Thông báo"
                            className="border-line relative h-10 w-10 rounded-xl dark:border-white/10 dark:hover:bg-white/5"
                          >
                            <Bell className="h-4 w-4 text-[#3f4651] dark:text-gray-300" />
                            {unreadCount > 0 && (
                              <span className="absolute top-2 right-2 h-2 w-2 rounded-full border-2 border-white bg-red-500 dark:border-[#0f1217]"></span>
                            )}
                          </Button>
                        </DropdownMenuTrigger>
                      </AppTooltip>
                      <DropdownMenuContent
                        align="end"
                        sideOffset={10}
                        className="border-vca-900/[0.08] w-80 rounded-2xl p-2 shadow-[0_18px_40px_-12px_rgba(13,33,73,0.28)] dark:border-white/10 dark:bg-[#1a1f26]"
                      >
                        <div className="mb-2 flex items-center justify-between border-b px-2 pb-2">
                          <span className="text-sm font-bold dark:text-white">Thông báo</span>
                          {unreadCount > 0 && (
                            <button
                              type="button"
                              onClick={handleMarkAllRead}
                              className="text-primary flex items-center gap-1 text-xs hover:underline"
                            >
                              <Check className="size-3" />
                              Đã đọc tất cả
                            </button>
                          )}
                        </div>
                        {notifications.length === 0 ? (
                          <div className="text-muted-foreground p-4 text-center text-xs">Không có thông báo mới</div>
                        ) : (
                          <div className="max-h-72 space-y-1 overflow-y-auto">
                            {notifications.map((n) => (
                              <div
                                key={n.id}
                                onClick={() => handleMarkRead(n.id)}
                                className={`cursor-pointer rounded-lg p-2.5 text-sm transition-colors ${
                                  n.readAt
                                    ? 'text-muted-foreground hover:bg-gray-50 dark:hover:bg-white/5'
                                    : 'bg-primary/5 hover:bg-primary/10 text-foreground font-medium dark:bg-white/5'
                                }`}
                              >
                                <div className="text-xs font-semibold">{n.title}</div>
                                <div className="text-muted-foreground mt-0.5 line-clamp-2 text-xs">{n.body}</div>
                                <div className="text-muted-foreground/70 mt-1 text-[10px]">
                                  {new Date(n.createdAt).toLocaleDateString('vi-VN')}
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </DropdownMenuContent>
                    </DropdownMenu>

                    {shopOn && (
                      <AppTooltip content={cartItemCount > 0 ? `Giỏ hàng · ${cartItemCount} sản phẩm` : 'Giỏ hàng'} side="bottom">
                        <Button
                          variant="outline"
                          size="icon"
                          aria-label="Giỏ hàng"
                          onClick={() => navigate('/cart')}
                          className="border-line relative h-10 w-10 rounded-xl dark:border-white/10 dark:hover:bg-white/5"
                        >
                          <ShoppingCart className="h-4 w-4 text-[#3f4651] dark:text-gray-300" />
                          {cartItemCount > 0 && (
                            <Badge className="bg-brand absolute -top-1 -right-1 flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[10px] text-white">
                              {cartItemCount}
                            </Badge>
                          )}
                        </Button>
                      </AppTooltip>
                    )}
                  </>
                )}

                <DropdownMenu>
                  <AppTooltip content="Tài khoản của bạn" side="bottom">
                    <DropdownMenuTrigger asChild>
                      <button
                        type="button"
                        aria-label="Mở menu tài khoản"
                        className="focus-visible:ring-vca-500 cursor-pointer rounded-full focus-visible:ring-2 focus-visible:outline-none"
                      >
                        <UserAvatar
                          name={user.name}
                          src={user.avatar}
                          className="h-9 w-9 border-2 border-white text-[14px] shadow-sm dark:border-white/20"
                        />
                      </button>
                    </DropdownMenuTrigger>
                  </AppTooltip>
                  <DropdownMenuContent
                    align="end"
                    sideOffset={10}
                    className="border-vca-900/[0.08] w-60 rounded-2xl p-2 shadow-[0_18px_40px_-12px_rgba(13,33,73,0.28)] dark:border-white/10 dark:bg-[#1a1f26]"
                  >
                    <div className="dark:bg-brand/10 bg-brand-soft mb-2 rounded-xl p-3">
                      <div className="text-sm font-bold dark:text-white">{user.name}</div>
                      <div className="text-muted-foreground text-xs dark:text-gray-400">
                        {isAdminRole(user.role) ? roleLabel(user.role) : 'Khách hàng thân thiết'}
                      </div>
                    </div>
                    {isAdminRole(user.role) ? (
                      <>
                        <DropdownMenuItem onClick={() => navigate('/admin')} className="dark:text-gray-200 dark:focus:bg-white/5">
                          Bảng điều khiển
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          onClick={() => navigate('/admin/grading')}
                          className="dark:text-gray-200 dark:focus:bg-white/5"
                        >
                          Hồ sơ thẩm định
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          onClick={() => navigate('/admin/products')}
                          className="dark:text-gray-200 dark:focus:bg-white/5"
                        >
                          Sản phẩm
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          onClick={() => navigate('/admin/settings')}
                          className="dark:text-gray-200 dark:focus:bg-white/5"
                        >
                          Cài đặt hệ thống
                        </DropdownMenuItem>
                      </>
                    ) : (
                      <>
                        <DropdownMenuItem
                          onClick={() => navigate('/account/collection')}
                          className="dark:text-gray-200 dark:focus:bg-white/5"
                        >
                          <Gift className="mr-2 h-4 w-4" />
                          Bộ sưu tập của tôi
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          onClick={() => navigate('/account/wallet')}
                          className="dark:text-gray-200 dark:focus:bg-white/5"
                        >
                          <Wallet className="mr-2 h-4 w-4" />
                          Ví VCA
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          onClick={() => navigate('/account/mystery-history')}
                          className="dark:text-gray-200 dark:focus:bg-white/5"
                        >
                          <History className="mr-2 h-4 w-4" />
                          Lịch sử quay
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          onClick={() => navigate('/account/deliveries')}
                          className="dark:text-gray-200 dark:focus:bg-white/5"
                        >
                          <Truck className="mr-2 h-4 w-4" />
                          Đơn giao thẻ
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          onClick={() => navigate('/account/orders')}
                          className="dark:text-gray-200 dark:focus:bg-white/5"
                        >
                          <Package className="mr-2 h-4 w-4" />
                          Đơn hàng đã đặt
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={() => navigate('/account')} className="dark:text-gray-200 dark:focus:bg-white/5">
                          <User className="mr-2 h-4 w-4" />
                          Tài khoản của tôi
                        </DropdownMenuItem>
                      </>
                    )}
                    <DropdownMenuSeparator className="dark:bg-white/10" />
                    <DropdownMenuItem
                      onClick={handleLogout}
                      className="text-red-600 focus:bg-red-50 dark:text-red-400 dark:focus:bg-red-950/20"
                    >
                      <LogOut className="mr-2 h-4 w-4" />
                      Đăng xuất
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </>
            ) : (
              <div className="flex items-center gap-2">
                <Button
                  variant="ghost"
                  size="sm"
                  asChild
                  className="text-vca-900 hover:bg-vca-50 hidden h-10 rounded-lg px-3.5 text-[13px] font-semibold sm:inline-flex dark:text-white"
                >
                  <Link to="/login">Đăng nhập</Link>
                </Button>
                <Button
                  size="sm"
                  asChild
                  className="bg-vca-900 hover:bg-vca-800 h-10 rounded-lg px-4 text-[13px] font-semibold text-white shadow-[inset_0_0_0_1px_rgba(226,196,131,0.35),0_6px_16px_-6px_rgba(13,33,73,0.6)]"
                >
                  <Link to="/register">Tạo tài khoản</Link>
                </Button>
              </div>
            )}
          </div>
        </div>
        {xmas && <Garland className="absolute inset-x-0 top-full -mt-[7px] h-[30px]" />}
      </header>
    </>
  );
}
