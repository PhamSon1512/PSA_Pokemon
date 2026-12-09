/**
 * Role helpers shared by server and client.
 * - `admin`: operates the website (content, catalogue, orders, users with role `user`).
 * - `superadmin`: the developer — everything an admin can, plus system config, roles,
 *   audit logs and any action on admin/superadmin accounts.
 */
export const SUPERADMIN_ROLE = 'superadmin';
export const ADMIN_ROLE = 'admin';

export function isAdminRole(role?: string | null): boolean {
  return role === ADMIN_ROLE || role === SUPERADMIN_ROLE;
}

export function isSuperadmin(role?: string | null): boolean {
  return role === SUPERADMIN_ROLE;
}

export const USER_ROLE = 'user';
/** Roles that exist in every install and cannot be edited or deleted from the roles page. */
export const BUILTIN_ROLES = [SUPERADMIN_ROLE, ADMIN_ROLE, USER_ROLE] as const;

export function isBuiltinRole(role?: string | null): boolean {
  return (BUILTIN_ROLES as readonly string[]).includes(role ?? '');
}

/** A custom staff role created on /admin/roles (not superadmin/admin/user). */
export function isStaffRole(role?: string | null): boolean {
  return !!role && !isBuiltinRole(role);
}

/** Vietnamese label for the account badge. Custom roles show their own name when given. */
export function roleLabel(role?: string | null, customName?: string | null): string {
  if (role === SUPERADMIN_ROLE) return 'Quản trị hệ thống';
  if (role === ADMIN_ROLE) return 'Quản trị viên';
  if (isStaffRole(role)) return customName || 'Nhân viên';
  return 'Khách hàng';
}

/**
 * The role an account actually holds right now, from its DB row: null when the account is
 * missing, locked or soft-deleted. Guards use this instead of the role baked into the JWT,
 * so demoting or locking someone takes effect on their next request.
 */
export function effectiveRole(row?: { role: string | null; status: string; deletedAt: Date | null } | null): string | null {
  if (!row || row.deletedAt || row.status === 'LOCKED') return null;
  return row.role ?? 'user';
}
