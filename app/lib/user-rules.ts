import { ADMIN_ROLE, SUPERADMIN_ROLE } from '~/lib/roles';

export type UserChange = { kind: 'role'; role: string } | { kind: 'lock' } | { kind: 'unlock' } | { kind: 'delete' };
type Who = { id: string; role: string | null };

/**
 * Role rank (owner rule, 2026-12): superadmin > admin > custom staff roles > user.
 * Every custom staff role shares one rank.
 */
export const RANK = { user: 0, staff: 10, admin: 50, superadmin: 100 } as const;

export function roleRank(role?: string | null): number {
  if (!role || role === 'user') return RANK.user;
  if (role === SUPERADMIN_ROLE) return RANK.superadmin;
  if (role === ADMIN_ROLE) return RANK.admin;
  return RANK.staff;
}

/** May `actor` give `role` to someone? superadmin is script-only; custom staff only hand out their own role or `user`. */
function roleGrantBlock(actor: Who, role: string): string | null {
  if (role === SUPERADMIN_ROLE) return 'Vai trò superadmin chỉ cấp bằng script trên máy dev';
  const own = roleRank(actor.role);
  const next = roleRank(role);
  if (next > own) return 'Chỉ cấp được vai trò ngang hoặc thấp hơn vai trò của bạn';
  // Two custom roles share a rank but not their permissions: staff may not swap someone into another staff role.
  if (own === RANK.staff && next === RANK.staff && role !== actor.role)
    return 'Bạn chỉ cấp được vai trò của chính mình hoặc Khách hàng';
  return null;
}

/**
 * Who may manage which account. Returns a Vietnamese reason when refused, null when allowed.
 * - Nobody acts on their own account.
 * - Actor acts only on accounts with a strictly lower rank.
 * - Role change: new role rank ≤ actor's rank, never `superadmin`.
 * - Lock/unlock: superadmin only.
 */
export function checkUserManagement(actor: Who, target: Who, change: UserChange): string | null {
  if (actor.id === target.id) return 'Không thể tự thay đổi vai trò, khoá hoặc xoá tài khoản của chính mình';
  const own = roleRank(actor.role);
  if (own === RANK.user) return 'Bạn không có quyền quản lý tài khoản';
  if (change.kind === 'role' && change.role === SUPERADMIN_ROLE) return roleGrantBlock(actor, change.role);
  if (roleRank(target.role) >= own) return 'Chỉ thao tác được với tài khoản có vai trò thấp hơn bạn';
  if (change.kind === 'lock' || change.kind === 'unlock') {
    return own === RANK.superadmin ? null : 'Chỉ quản trị hệ thống được khoá hoặc mở khoá tài khoản';
  }
  if (change.kind === 'role') return roleGrantBlock(actor, change.role);
  return null;
}

/** Role slugs `actor` may hand out (for the picker). */
export function assignableRoles(actor: Who, roleSlugs: string[]): string[] {
  if (roleRank(actor.role) === RANK.user) return [];
  return roleSlugs.filter((r) => roleGrantBlock(actor, r) === null);
}

/** What the users table offers for one row. */
export function allowedUserActions(actor: Who, target: Who) {
  return {
    view: true,
    delete: checkUserManagement(actor, target, { kind: 'delete' }) === null,
    role: checkUserManagement(actor, target, { kind: 'role', role: 'user' }) === null,
    lock: checkUserManagement(actor, target, { kind: 'lock' }) === null,
  };
}
