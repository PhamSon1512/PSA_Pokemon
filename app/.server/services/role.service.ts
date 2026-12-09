import type { DrizzleDb } from '../db';
import { and, count, eq, isNull } from 'drizzle-orm';
import { cellsFromPairs, pairsForCells, permKey } from '~/lib/rbac-catalog';
import { isAdminRole, isBuiltinRole } from '~/lib/roles';
import { permissions, rolePermissions, roles, users } from '~/models';
import { AuthorizationError, ConflictError, NotFoundError, ValidationError } from '../errors';
import { enforce, ensurePolicies, invalidatePolicyCache } from '../rbac';
import { ensurePermissionCatalog } from './rbac-seed.service';
import { moveRoleHoldersToUser } from './user.service';

// ─── Role CRUD ────────────────────────────────────────────────────────────────

export async function listRoles(db: DrizzleDb) {
  return db.query.roles.findMany();
}

export async function createRole(db: DrizzleDb, input: { slug: string; name: string; description?: string; parentSlug?: string }) {
  const existing = await db.query.roles.findFirst({
    where: { slug: input.slug },
  });
  if (existing) throw new ConflictError(`Role "${input.slug}" already exists`, 'CONFLICT');

  if (input.parentSlug) {
    const parent = await db.query.roles.findFirst({
      where: { slug: input.parentSlug },
    });
    if (!parent) throw new NotFoundError(`Parent role "${input.parentSlug}"`, 'NOT_FOUND');
  }

  const [role] = await db.insert(roles).values(input).returning();
  invalidatePolicyCache();
  return role;
}

export async function updateRole(
  db: DrizzleDb,
  slug: string,
  input: Partial<{ name: string; description: string; parentSlug: string | null }>,
) {
  const existing = await db.query.roles.findFirst({
    where: { slug },
  });
  if (!existing) throw new NotFoundError(`Role "${slug}"`, 'NOT_FOUND');

  const [updated] = await db.update(roles).set(input).where(eq(roles.slug, slug)).returning();
  invalidatePolicyCache();
  return updated;
}

export async function deleteRole(db: DrizzleDb, slug: string) {
  const existing = await db.query.roles.findFirst({
    where: { slug },
  });
  if (!existing) throw new NotFoundError(`Role "${slug}"`, 'NOT_FOUND');

  await db.delete(roles).where(eq(roles.slug, slug));
  invalidatePolicyCache();
}

// ─── Staff roles (roles page, admins + superadmin) ───────────────────────────

export const ROLE_SLUG_RE = /^[a-z0-9][a-z0-9_-]{1,47}$/;

/** Every role with its ticked matrix cells and how many active accounts hold it. */
export async function listRolesForMatrix(db: DrizzleDb) {
  const [roleRows, permRows, holderRows] = await Promise.all([
    db.select().from(roles),
    db
      .select({ roleSlug: rolePermissions.roleSlug, resource: permissions.resource, action: permissions.action })
      .from(rolePermissions)
      .innerJoin(permissions, eq(rolePermissions.permissionId, permissions.id)),
    db.select({ role: users.role, n: count() }).from(users).where(isNull(users.deletedAt)).groupBy(users.role),
  ]);
  const byRole = new Map<string, { resource: string; action: string }[]>();
  for (const r of permRows) byRole.set(r.roleSlug, [...(byRole.get(r.roleSlug) ?? []), r]);
  const holders = new Map(holderRows.map((h) => [h.role ?? 'user', h.n]));
  return roleRows.map((r) => ({
    slug: r.slug,
    name: r.name,
    description: r.description,
    builtin: isBuiltinRole(r.slug),
    cells: cellsFromPairs(byRole.get(r.slug) ?? []),
    userCount: holders.get(r.slug) ?? 0,
  }));
}

/** Throws unless `actorRole` may manage staff roles (admin or superadmin, from the DB). */
function assertRoleManager(actorRole: string | null) {
  if (!isAdminRole(actorRole)) throw new AuthorizationError('Bạn không có quyền quản lý vai trò', 'FORBIDDEN');
}

/**
 * Create or update a custom staff role and replace its permissions with the ticked cells.
 * The actor may grant only permissions they hold; built-in roles are never touched here.
 */
export async function saveStaffRole(
  db: DrizzleDb,
  actorRole: string | null,
  input: { mode: 'create' | 'update'; slug: string; name: string; description?: string | null; cells: string[] },
) {
  assertRoleManager(actorRole);
  const slug = input.slug.trim();
  const name = input.name.trim();
  if (name.length < 2 || name.length > 60)
    throw new ValidationError('Tên vai trò cần từ 2 đến 60 ký tự', 'VALIDATION_FAILED', { field: 'name' });
  if (!ROLE_SLUG_RE.test(slug)) {
    throw new ValidationError('Mã vai trò chỉ gồm chữ thường không dấu, số, dấu gạch (2–48 ký tự)', 'VALIDATION_FAILED', {
      field: 'slug',
    });
  }
  if (isBuiltinRole(slug))
    throw new ValidationError('Không thể sửa vai trò mặc định của hệ thống', 'VALIDATION_FAILED', { field: 'slug' });

  const pairs = pairsForCells(input.cells);
  await ensurePolicies(db);
  const denied = pairs.find((p) => !enforce(actorRole!, p.resource.replace(/\/\*$/, ''), p.action));
  if (denied) throw new AuthorizationError('Bạn chỉ cấp được những quyền mà chính bạn đang có', 'FORBIDDEN');

  const [existing] = await db.select().from(roles).where(eq(roles.slug, slug)).limit(1);
  const description = input.description?.trim() || null;
  if (input.mode === 'create') {
    if (existing) throw new ConflictError('Mã vai trò này đã có, hãy đổi mã khác', 'CONFLICT', { field: 'slug' });
    await db.insert(roles).values({ slug, name, description });
  } else {
    if (!existing) throw new NotFoundError('Vai trò', 'NOT_FOUND');
    await db.update(roles).set({ name, description, updatedAt: new Date() }).where(eq(roles.slug, slug));
  }

  const ids = await ensurePermissionCatalog(db);
  await db.delete(rolePermissions).where(eq(rolePermissions.roleSlug, slug));
  const rows = pairs.map((p) => ({ roleSlug: slug, permissionId: ids.get(permKey(p))! })).filter((r) => r.permissionId);
  if (rows.length) await db.insert(rolePermissions).values(rows).onConflictDoNothing();
  invalidatePolicyCache();
  return { slug, name, permissionCount: rows.length };
}

/**
 * Delete a custom staff role. When accounts still hold it, refuses unless `moveUsers` is set,
 * in which case they are moved to `user` (and signed out) first.
 */
export async function deleteStaffRole(db: DrizzleDb, actorRole: string | null, slug: string, opts: { moveUsers: boolean }) {
  assertRoleManager(actorRole);
  if (isBuiltinRole(slug)) throw new ValidationError('Không thể xoá vai trò mặc định của hệ thống', 'VALIDATION_FAILED');
  const [existing] = await db.select().from(roles).where(eq(roles.slug, slug)).limit(1);
  if (!existing) throw new NotFoundError('Vai trò', 'NOT_FOUND');
  const [{ n }] = await db
    .select({ n: count() })
    .from(users)
    .where(and(eq(users.role, slug), isNull(users.deletedAt)));
  if (n > 0 && !opts.moveUsers) {
    throw new ConflictError(`Còn ${n} tài khoản đang giữ vai trò này. Hãy chuyển họ về Khách hàng trước khi xoá.`, 'CONFLICT', {
      holders: n,
    });
  }
  const moved = await moveRoleHoldersToUser(db, slug);
  await db.delete(roles).where(eq(roles.slug, slug));
  invalidatePolicyCache();
  return { moved, name: existing.name };
}
