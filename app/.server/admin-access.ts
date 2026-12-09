/**
 * Which admin sections the signed-in staff member may open.
 * The layout uses `allowedPrefixes` to filter the sidebar; requireAdminSession enforces it for staff.
 *
 * Admin/superadmin see everything they could before; custom staff roles get only the sections
 * their permissions cover (module "Xem" permission → that module's admin pages).
 */
import type { AdminModule, PermAction } from '~/lib/rbac-catalog';
import { eq } from 'drizzle-orm';
import { ADMIN_ACCESS_PERM, ADMIN_MODULES, moduleForAdminPath } from '~/lib/rbac-catalog';
import { effectiveRole, isAdminRole, isSuperadmin } from '~/lib/roles';
import { users } from '~/models';
import { enforce, ensurePolicies } from './rbac';

export type AdminAccess = {
  role: string | null;
  isSuperadmin: boolean;
  /** Admin paths (e.g. "/admin/orders") this account may open. "*" = every non-system section. */
  allowedPrefixes: string[];
};

/** True when `role` holds every pair of `module`'s `action` (policies must be loaded). */
export function roleHasModuleAction(role: string, module: AdminModule, action: PermAction): boolean {
  const pairs = module.actions[action];
  if (!pairs || pairs.length === 0) return false;
  return pairs.every((p) => enforce(role, p.resource.replace(/\/\*$/, ''), p.action));
}

/** True when a staff role may sign into /admin at all (policies must be loaded). */
export function roleCanEnterAdmin(role: string): boolean {
  return enforce(role, '/api/admin/*', 'GET') || enforce(role, ADMIN_ACCESS_PERM.resource, ADMIN_ACCESS_PERM.action);
}

/** Admin page prefixes a custom staff role may open (policies must be loaded). */
export function staffPrefixes(role: string): string[] {
  if (!roleCanEnterAdmin(role)) return [];
  return ['/admin', ...ADMIN_MODULES.filter((m) => roleHasModuleAction(role, m, 'view')).flatMap((m) => m.adminPaths)];
}

/**
 * Which permission a page write needs: deleting needs "Xoá", creating needs "Thêm",
 * everything else (status changes, approve, edit, cancel…) needs "Sửa".
 * `intent` is the form's `intent` field when the page posts one.
 */
export function staffActionFor(path: string, method: string, intent?: string | null): PermAction {
  const m = method.toUpperCase();
  const i = (intent ?? '').toLowerCase();
  if (m === 'DELETE' || /(^|[-_])(delete|remove|destroy|purge|trash)([-_]|$)/.test(i)) return 'delete';
  if (/(^|[-_])(create|add|new|duplicate|import)([-_]|$)/.test(i) || /\/new$/.test(path)) return 'create';
  return 'update';
}

/**
 * May a custom staff role use this admin page with this method? GET needs the module's "Xem";
 * a write needs the specific permission from staffActionFor (falls back to "Sửa" when the
 * module defines no separate create/delete permission). The dashboard (/admin) is read-only for staff.
 * Policies must be loaded.
 */
export function staffMayUse(role: string, path: string, method: string, intent?: string | null): boolean {
  if (path === '/admin') return method === 'GET' || method === 'HEAD';
  const module = moduleForAdminPath(path);
  if (!module) return false;
  if (method === 'GET' || method === 'HEAD') return roleHasModuleAction(role, module, 'view');
  let action = staffActionFor(path, method, intent);
  if (!module.actions[action]?.length) action = 'update';
  return roleHasModuleAction(role, module, action);
}

export async function getAdminAccess(db: any, userId: string): Promise<AdminAccess> {
  const [row] = await db
    .select({ role: users.role, status: users.status, deletedAt: users.deletedAt })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  const role = effectiveRole(row);
  if (isSuperadmin(role))
    return { role, isSuperadmin: true, allowedPrefixes: ['*', '/admin/system', '/admin/audit-logs', '/admin/roles'] };
  if (isAdminRole(role)) return { role, isSuperadmin: false, allowedPrefixes: ['*', '/admin/roles'] };
  if (!role) return { role, isSuperadmin: false, allowedPrefixes: [] };
  await ensurePolicies(db);
  return { role, isSuperadmin: false, allowedPrefixes: staffPrefixes(role) };
}

/** True when `path` (e.g. "/admin/orders") is open to this access. System paths need explicit listing. */
export function canOpen(access: Pick<AdminAccess, 'allowedPrefixes'>, path: string): boolean {
  const SYSTEM = ['/admin/system', '/admin/audit-logs', '/admin/roles'];
  if (access.allowedPrefixes.includes(path)) return true;
  if (SYSTEM.some((p) => path.startsWith(p))) return access.allowedPrefixes.some((p) => p !== '*' && path.startsWith(p));
  if (access.allowedPrefixes.includes('*')) return true;
  return access.allowedPrefixes.some((p) => p !== '/admin' && (path === p || path.startsWith(`${p}/`)));
}
