/** Display helpers for the admin dashboard (Vietnamese locale). */

export function formatVnd(n: number): string {
  return `${Math.round(n).toLocaleString('vi-VN')} ₫`;
}

/** Short money for axes and tight spots: 1,2 tỷ · 3,5 tr · 800 k. */
export function formatVndShort(n: number): string {
  const abs = Math.abs(n);
  const fmt = (v: number) => v.toLocaleString('vi-VN', { maximumFractionDigits: 1 });
  if (abs >= 1e9) return `${fmt(n / 1e9)} tỷ`;
  if (abs >= 1e6) return `${fmt(n / 1e6)} tr`;
  if (abs >= 1e3) return `${fmt(n / 1e3)} k`;
  return fmt(n);
}

export function formatNumber(n: number): string {
  return n.toLocaleString('vi-VN');
}

export function formatDayMonth(ms: number): string {
  const d = new Date(ms);
  return d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Asia/Ho_Chi_Minh' });
}

export function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Ho_Chi_Minh' });
}

export const ORDER_STATUS_LABELS: Record<string, string> = {
  PENDING: 'Chờ xác nhận',
  CONFIRMED: 'Đã xác nhận',
  PACKING: 'Đang đóng gói',
  SHIPPED: 'Đang giao',
  DELIVERED: 'Đã giao',
  CANCELLED: 'Đã hủy',
  RETURNED: 'Hoàn trả',
};

export const ORDER_STATUS_ORDER = ['PENDING', 'CONFIRMED', 'PACKING', 'SHIPPED', 'DELIVERED', 'CANCELLED', 'RETURNED'];

export const ORDER_STATUS_TONES: Record<string, 'success' | 'warning' | 'danger' | 'info' | 'neutral'> = {
  PENDING: 'warning',
  CONFIRMED: 'info',
  PACKING: 'info',
  SHIPPED: 'info',
  DELIVERED: 'success',
  CANCELLED: 'danger',
  RETURNED: 'neutral',
};
