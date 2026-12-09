import type { XiorRequestConfig } from 'xior';
import { toast } from 'sonner';
import xior from 'xior';
import dedupePlugin from 'xior/plugins/dedupe';
import errorCachePlugin from 'xior/plugins/error-cache';
import throttlePlugin from 'xior/plugins/throttle';

// Extend XiorRequestConfig to support the `_retry` flag
declare module 'xior' {
  interface XiorRequestConfig {
    _retry?: boolean;
  }
}

// Auth lives in HttpOnly cookies the browser sends with every same-origin request:
// this client never reads or attaches a token itself.

// One refresh at a time; requests that hit 401 meanwhile wait for it.
let refreshing: Promise<void> | null = null;

/** Clear the HttpOnly cookies server-side (JS cannot), then go to the login page. */
function forceLogout() {
  fetch('/logout', { method: 'POST' })
    .catch(() => {})
    .finally(() => {
      window.location.href = '/login';
    });
}

export const http = xior.create();

// ─── Response interceptor ─────────────────────────────────────────────────────
http.interceptors.response.use(
  (response) => response,
  async (error) => {
    const status: number | undefined = error.response?.status;
    const originalRequest: XiorRequestConfig | undefined = error.config;

    // Skip refresh/logout flow for auth endpoints (e.g. login with wrong credentials returns 401)
    const AUTH_ENDPOINTS = ['/api/auth/login', '/api/auth/refresh'];
    const requestUrl = originalRequest?.url ?? '';
    const isAuthEndpoint = AUTH_ENDPOINTS.some((ep) => requestUrl.includes(ep));

    // 401 → silently rotate the cookies with the refresh cookie, then retry once.
    if (status === 401 && originalRequest && !originalRequest._retry && !isAuthEndpoint) {
      originalRequest._retry = true;
      try {
        refreshing ??= xior
          .create()
          .post('/api/auth/refresh', {})
          .then(() => undefined)
          .finally(() => {
            refreshing = null;
          });
        await refreshing;
        return http.request(originalRequest);
      } catch (refreshError) {
        toast.error('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.');
        forceLogout();
        return Promise.reject(refreshError);
      }
    }

    // No global toast here: every caller shows its own Vietnamese message via apiErrorMessage(),
    // a toast from here too would double up (and the server never sends `data.message`).
    return Promise.reject(error);
  },
);

http.plugins.use(errorCachePlugin());
http.plugins.use(dedupePlugin());
http.plugins.use(throttlePlugin());

/** Extract the error message from an xior API error response */
export function getApiError(err: unknown, fallback = 'Something went wrong'): string {
  return (err as { response?: { data?: { error?: { message?: string } } } })?.response?.data?.error?.message ?? fallback;
}

/**
 * User-facing message for a failed API call. Handles both server shapes:
 * `{ error: "text" }` and `{ error: { message, field } }`, plus rate limits and network failures.
 */
export function apiErrorMessage(err: unknown, fallback = 'Có lỗi xảy ra, vui lòng thử lại'): string {
  const e = err as { response?: { status?: number; data?: any } } | null;
  const status = e?.response?.status;
  const data = e?.response?.data;
  if (data?.error && typeof data.error === 'object' && typeof data.error.message === 'string') return data.error.message;
  if (typeof data?.error === 'string' && data.error && !/^(Unauthorized|Forbidden|Not found)$/i.test(data.error)) return data.error;
  if (typeof data?.message === 'string' && data.message) return data.message;
  if (status === 429) return 'Bạn thao tác quá nhanh, vui lòng thử lại sau ít phút';
  if (status === 401) return 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại';
  if (status === 403) return 'Bạn không có quyền thực hiện thao tác này';
  if (status === 404) return 'Không tìm thấy dữ liệu';
  if (!e?.response) return 'Không kết nối được máy chủ. Kiểm tra mạng rồi thử lại';
  return fallback;
}
