/**
 * Admin permission catalogue — the "module × action" matrix shown on /admin/roles.
 * Shared by server (guards, role service) and client (matrix UI). Pure, no DB.
 *
 * A permission is a (resource, HTTP method) pair, checked per request by the RBAC engine
 * (app/.server/rbac.ts). Resources ending in "/*" cover the path itself and everything below it.
 * Superadmin-only areas (system config, roles, audit logs) are deliberately absent.
 */
export type PermAction = 'view' | 'create' | 'update' | 'delete';
export type PermPair = { resource: string; action: string };

export const ACTION_ORDER: PermAction[] = ['view', 'create', 'update', 'delete'];
export const ACTION_LABELS: Record<PermAction, string> = { view: 'Xem', create: 'Thêm', update: 'Sửa', delete: 'Xoá' };

export type AdminModule = {
  key: string;
  label: string;
  hint: string;
  /** Admin pages this module opens (prefix match). */
  adminPaths: string[];
  actions: Partial<Record<PermAction, PermPair[]>>;
};

/** Marker: "may sign into /admin". Added automatically to any role holding a module permission. */
export const ADMIN_ACCESS_PERM: PermPair = { resource: '/admin', action: 'GET' };
/** Image uploads used by the editors — given with any create/update permission. */
const MEDIA_READ: PermPair[] = [{ resource: '/api/media/*', action: 'GET' }];
const MEDIA_WRITE: PermPair[] = [{ resource: '/api/media/*', action: 'POST' }];

const on = (prefixes: string[], methods: string[]): PermPair[] =>
  prefixes.flatMap((p) => methods.map((action) => ({ resource: `${p}/*`, action })));

export const ADMIN_MODULES: AdminModule[] = [
  {
    key: 'orders',
    label: 'Đơn hàng',
    hint: 'Xem đơn, cập nhật trạng thái, xác nhận thanh toán',
    adminPaths: ['/admin/orders'],
    actions: { view: on(['/api/admin/orders'], ['GET']), update: on(['/api/admin/orders'], ['PATCH', 'POST']) },
  },
  {
    key: 'products',
    label: 'Sản phẩm',
    hint: 'Sản phẩm, thẻ bài, sản phẩm nổi bật',
    adminPaths: ['/admin/products', '/admin/featured'],
    actions: {
      view: on(['/api/admin/products', '/api/admin/cards', '/api/admin/featured-items'], ['GET']),
      create: on(['/api/admin/products', '/api/admin/cards', '/api/admin/featured-items'], ['POST']),
      update: on(['/api/admin/products', '/api/admin/cards', '/api/admin/featured-items'], ['PUT', 'PATCH']),
      delete: on(['/api/admin/products', '/api/admin/cards', '/api/admin/featured-items'], ['DELETE']),
    },
  },
  {
    key: 'categories',
    label: 'Danh mục',
    hint: 'Danh mục sản phẩm',
    adminPaths: ['/admin/categories'],
    actions: {
      view: on(['/api/admin/categories'], ['GET']),
      create: on(['/api/admin/categories'], ['POST']),
      update: on(['/api/admin/categories'], ['PATCH', 'PUT']),
      delete: on(['/api/admin/categories'], ['DELETE']),
    },
  },
  {
    key: 'badges',
    label: 'Nhãn nổi bật',
    hint: 'Nhãn gắn trên sản phẩm (Hot, Mới...)',
    adminPaths: ['/admin/badges'],
    actions: {
      view: on(['/api/admin/badges'], ['GET']),
      create: on(['/api/admin/badges'], ['POST']),
      update: on(['/api/admin/badges'], ['PATCH', 'PUT']),
      delete: on(['/api/admin/badges'], ['DELETE']),
    },
  },
  {
    key: 'mystery',
    label: 'Túi mù',
    hint: 'Túi mù, thẻ trong túi, tỉ lệ, lịch sử mở túi',
    adminPaths: ['/admin/mystery-packs'],
    actions: {
      view: on(['/api/admin/mystery-packs', '/api/admin/mystery-pulls'], ['GET']),
      create: on(['/api/admin/mystery-packs'], ['POST']),
      update: on(['/api/admin/mystery-packs'], ['PATCH', 'PUT']),
      delete: on(['/api/admin/mystery-packs'], ['DELETE']),
    },
  },
  {
    key: 'topups',
    label: 'Nạp ví',
    hint: 'Duyệt hoặc từ chối yêu cầu nạp ví',
    adminPaths: ['/admin/wallet-topups'],
    actions: { view: on(['/api/admin/wallet-topups'], ['GET']), update: on(['/api/admin/wallet-topups'], ['POST', 'PATCH']) },
  },
  {
    key: 'deliveries',
    label: 'Giao thẻ',
    hint: 'Yêu cầu giao thẻ từ túi mù',
    adminPaths: ['/admin/deliveries'],
    actions: { view: on(['/api/admin/deliveries'], ['GET']), update: on(['/api/admin/deliveries'], ['POST', 'PATCH']) },
  },
  {
    key: 'grading',
    label: 'Thẩm định',
    hint: 'Hồ sơ thẩm định, chấm điểm, cấp chứng nhận',
    adminPaths: ['/admin/grading', '/admin/certificates'],
    actions: {
      view: on(['/api/admin/grading', '/api/admin/certificates'], ['GET']),
      create: on(['/api/admin/certificates'], ['POST']),
      update: on(['/api/admin/grading', '/api/admin/certificates'], ['PATCH', 'POST', 'PUT']),
      delete: on(['/api/admin/certificates'], ['DELETE']),
    },
  },
  {
    key: 'posts',
    label: 'Bài viết',
    hint: 'Bài viết, tin tức',
    adminPaths: ['/admin/blog'],
    actions: {
      view: on(['/api/admin/posts'], ['GET']),
      create: on(['/api/admin/posts'], ['POST']),
      update: on(['/api/admin/posts'], ['PUT', 'PATCH']),
      delete: on(['/api/admin/posts'], ['DELETE']),
    },
  },
  {
    key: 'content',
    label: 'Nội dung web',
    hint: 'Nội dung trang chủ, cảm nhận khách hàng, gửi thông báo',
    adminPaths: ['/admin/content', '/admin/testimonials'],
    actions: {
      view: on(['/api/admin/content', '/api/admin/testimonials'], ['GET']),
      create: on(['/api/admin/content', '/api/admin/testimonials', '/api/admin/notifications'], ['POST']),
      update: on(['/api/admin/content', '/api/admin/testimonials'], ['PATCH', 'PUT']),
      delete: on(['/api/admin/content', '/api/admin/testimonials'], ['DELETE']),
    },
  },
  {
    key: 'payments',
    label: 'Thanh toán VietQR',
    hint: 'Tài khoản ngân hàng nhận tiền',
    adminPaths: ['/admin/payment-accounts'],
    actions: {
      view: on(['/api/admin/payment-accounts'], ['GET']),
      create: on(['/api/admin/payment-accounts'], ['POST']),
      update: on(['/api/admin/payment-accounts'], ['PATCH', 'PUT']),
      delete: on(['/api/admin/payment-accounts'], ['DELETE']),
    },
  },
  {
    key: 'settings',
    label: 'Cài đặt chung',
    hint: 'Thông tin cửa hàng, liên hệ',
    adminPaths: ['/admin/settings'],
    actions: { view: on(['/api/admin/settings'], ['GET']), update: on(['/api/admin/settings'], ['PATCH', 'POST']) },
  },
  {
    key: 'users',
    label: 'Người dùng',
    hint: 'Xem khách hàng, đổi vai trò, xoá tài khoản',
    adminPaths: ['/admin/users'],
    actions: {
      view: on(['/api/admin/users'], ['GET']),
      update: on(['/api/admin/users'], ['PATCH']),
      delete: on(['/api/admin/users'], ['DELETE']),
    },
  },
];

export const permKey = (p: PermPair) => `${p.action}::${p.resource}`;
export const cellKey = (moduleKey: string, action: PermAction) => `${moduleKey}:${action}`;

/** Every cell of the matrix, in display order. */
export const ALL_CELLS: string[] = ADMIN_MODULES.flatMap((m) =>
  ACTION_ORDER.filter((a) => m.actions[a]).map((a) => cellKey(m.key, a)),
);

function cellPairs(cell: string): PermPair[] {
  const [mk, a] = cell.split(':') as [string, PermAction];
  return ADMIN_MODULES.find((m) => m.key === mk)?.actions[a] ?? [];
}

/** Every (resource, method) the catalogue can ever grant — used to seed the permissions table. */
export function catalogPairs(): PermPair[] {
  const seen = new Map<string, PermPair>();
  for (const p of [ADMIN_ACCESS_PERM, ...MEDIA_READ, ...MEDIA_WRITE, ...ALL_CELLS.flatMap(cellPairs)]) seen.set(permKey(p), p);
  return [...seen.values()];
}

/** Ticked cells → permission pairs to store (plus admin access + media when needed). */
export function pairsForCells(cells: string[]): PermPair[] {
  const valid = cells.filter((c) => ALL_CELLS.includes(c));
  if (valid.length === 0) return [];
  const out = new Map<string, PermPair>();
  const add = (p: PermPair) => out.set(permKey(p), p);
  add(ADMIN_ACCESS_PERM);
  MEDIA_READ.forEach(add);
  if (valid.some((c) => !c.endsWith(':view'))) MEDIA_WRITE.forEach(add);
  valid.flatMap(cellPairs).forEach(add);
  return [...out.values()];
}

/** Stored pairs → ticked cells. A cell is ticked when all its pairs are held. `*`/`*` ticks everything. */
export function cellsFromPairs(pairs: PermPair[]): string[] {
  if (pairs.some((p) => p.resource === '*' && p.action === '*')) return [...ALL_CELLS];
  const held = new Set(pairs.map(permKey));
  return ALL_CELLS.filter((c) => cellPairs(c).every((p) => held.has(permKey(p))));
}

export function moduleForAdminPath(path: string): AdminModule | null {
  return ADMIN_MODULES.find((m) => m.adminPaths.some((p) => path === p || path.startsWith(`${p}/`))) ?? null;
}

const compiled = new Map<string, RegExp>();

/** Path matching used by the RBAC engine: exact, ":param" = one segment, trailing "/*" = path and below. */
export function matchResource(request: string, pattern: string): boolean {
  if (pattern === request) return true;
  if (pattern.endsWith('/*')) {
    const base = pattern.slice(0, -2);
    return request === base || request.startsWith(`${base}/`);
  }
  if (!pattern.includes(':')) return false;
  const escaped = pattern.replace(/[.+?^${}()|[\]\\*]/g, '\\$&');
  return new RegExp(`^${escaped.replace(/:[^/]+/g, '[^/]+')}\\/?$`).test(request);
}

/** Vietnamese summary of a cell list, e.g. for a role card: "Đơn hàng (Xem, Sửa) · Sản phẩm (Xem)". */
export function summarizeCells(cells: string[]): string {
  const set = new Set(cells);
  return ADMIN_MODULES.map((m) => {
    const acts = ACTION_ORDER.filter((a) => set.has(cellKey(m.key, a))).map((a) => ACTION_LABELS[a]);
    return acts.length ? `${m.label} (${acts.join(', ')})` : '';
  })
    .filter(Boolean)
    .join(' · ');
}
