import { isRouteErrorResponse, Link, useRevalidator, useRouteError } from 'react-router';
import { Home, RefreshCw } from 'lucide-react';
import { Button } from '~/components/ui/button';

/**
 * Vietnamese error screen for a route segment (public site or admin): says what happened,
 * offers "Thử lại" and a way back. Stack traces only in development.
 */
export function RouteError({ homeHref = '/', homeLabel = 'Về trang chủ' }: { homeHref?: string; homeLabel?: string }) {
  const error = useRouteError();
  const revalidator = useRevalidator();
  const status = isRouteErrorResponse(error) ? error.status : 500;

  const title =
    status === 404
      ? 'Không tìm thấy trang'
      : status === 403
        ? 'Bạn không có quyền xem trang này'
        : status === 401
          ? 'Bạn cần đăng nhập'
          : 'Trang tạm thời gặp sự cố';
  const detail =
    status === 404
      ? 'Trang bạn tìm có thể đã bị xoá, đổi đường dẫn hoặc chưa được mở bán.'
      : status === 403 || status === 401
        ? 'Đăng nhập bằng tài khoản có quyền phù hợp rồi thử lại.'
        : 'Đã có lỗi khi tải dữ liệu. Bạn thử lại sau ít giây; nếu vẫn lỗi, hãy liên hệ VCA để được hỗ trợ.';

  return (
    <div role="alert" className="flex min-h-[60vh] w-full items-center justify-center px-6 py-16">
      <div className="max-w-md space-y-4 text-center">
        <p className="text-vca-900/40 font-mono text-6xl font-bold dark:text-white/30">{status}</p>
        <h1 className="text-2xl font-semibold">{title}</h1>
        <p className="text-muted-foreground text-sm leading-relaxed">{detail}</p>
        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          {status !== 404 && (
            <Button
              type="button"
              variant="outline"
              onClick={() => revalidator.revalidate()}
              disabled={revalidator.state !== 'idle'}
            >
              <RefreshCw className={revalidator.state !== 'idle' ? 'mr-2 h-4 w-4 animate-spin' : 'mr-2 h-4 w-4'} /> Thử lại
            </Button>
          )}
          <Button asChild>
            <Link to={homeHref}>
              <Home className="mr-2 h-4 w-4" /> {homeLabel}
            </Link>
          </Button>
        </div>
        {import.meta.env.DEV && error instanceof Error && (
          <pre className="mt-6 max-h-64 overflow-auto rounded-lg bg-black/5 p-3 text-left text-xs">{error.stack}</pre>
        )}
      </div>
    </div>
  );
}
