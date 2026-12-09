import { describe, expect, it } from 'vitest';
import {
  ADMIN_ACCESS_PERM,
  ADMIN_MODULES,
  cellsFromPairs,
  matchResource,
  moduleForAdminPath,
  pairsForCells,
  permKey,
} from '~/lib/rbac-catalog';

describe('matchResource', () => {
  it('"/*" khớp chính đường dẫn gốc và mọi đường dẫn con', () => {
    expect(matchResource('/api/admin/orders', '/api/admin/orders/*')).toBe(true);
    expect(matchResource('/api/admin/orders/abc/status', '/api/admin/orders/*')).toBe(true);
    expect(matchResource('/api/admin/orders-x', '/api/admin/orders/*')).toBe(false);
    expect(matchResource('/api/admin/*', '/api/admin/orders/*')).toBe(false);
  });
  it(':param khớp một đoạn', () => {
    expect(matchResource('/api/users/abc', '/api/users/:id')).toBe(true);
    expect(matchResource('/api/users/abc/x', '/api/users/:id')).toBe(false);
  });
});

describe('catalog', () => {
  it('không có khu vực chỉ dành cho quản trị hệ thống', () => {
    const paths = ADMIN_MODULES.flatMap((m) => m.adminPaths);
    for (const p of ['/admin/system', '/admin/roles', '/admin/audit-logs']) expect(paths).not.toContain(p);
    const res = ADMIN_MODULES.flatMap((m) =>
      Object.values(m.actions)
        .flat()
        .map((x) => x!.resource),
    );
    expect(
      res.some(
        (r) =>
          r.startsWith('/api/admin/roles') ||
          r.startsWith('/api/admin/permissions') ||
          r.startsWith('/api/admin/system') ||
          r.startsWith('/api/admin/audit-logs'),
      ),
    ).toBe(false);
  });

  it('moduleForAdminPath tìm đúng mục', () => {
    expect(moduleForAdminPath('/admin/orders/123')?.key).toBe('orders');
    expect(moduleForAdminPath('/admin/certificates')?.key).toBe('grading');
    expect(moduleForAdminPath('/admin')).toBeNull();
  });

  it('pairsForCells + cellsFromPairs khứ hồi, kèm quyền vào trang quản trị', () => {
    const pairs = pairsForCells(['orders:view', 'orders:update']);
    expect(pairs.map(permKey)).toContain(permKey(ADMIN_ACCESS_PERM));
    expect(cellsFromPairs(pairs).sort()).toEqual(['orders:update', 'orders:view']);
    expect(pairsForCells([])).toEqual([]);
  });

  it('quyền "*" tích toàn bộ ma trận', () => {
    const all = ADMIN_MODULES.flatMap((m) => Object.keys(m.actions).map((a) => `${m.key}:${a}`));
    expect(cellsFromPairs([{ resource: '*', action: '*' }]).length).toBe(all.length);
  });
});
