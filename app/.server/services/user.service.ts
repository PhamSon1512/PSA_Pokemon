import type { DrizzleDb } from '../db';
import type { PaginatedUsers, SafeUser, UpdateUserInput } from '../types';
import type { UserChange } from '~/lib/user-rules';
import { and, count, desc, eq, inArray, isNull, ne, sql } from 'drizzle-orm';
import { isAdminRole } from '~/lib/roles';
import { checkUserManagement } from '~/lib/user-rules';
import { mysteryPulls, orders, roles, users, walletTopups } from '~/models';
import { AuthorizationError, NotFoundError, ValidationError } from '../errors';
import { buildPatch } from './_helpers';
import { toSafeUser } from './_user-mapper';

async function ensureNotLastAdmin(db: DrizzleDb, targetUser: { id: string; role: string | null; status?: string }) {
  if (!isAdminRole(targetUser.role)) return;
  const [{ adminCount }] = await db
    .select({ adminCount: count() })
    .from(users)
    .where(and(inArray(users.role, ['admin', 'superadmin']), eq(users.status, 'ACTIVE'), isNull(users.deletedAt)));
  if (adminCount <= 1) {
    throw new ValidationError('Không thể khóa hoặc hạ quyền quản trị viên cuối cùng của hệ thống', 'VALIDATION_FAILED');
  }
}

export type { SafeUser, PaginatedUsers };

/**
 * Enforce the role-rank rules (app/lib/user-rules.ts) with the ACTOR'S ROLE READ FROM THE DB (a demoted account's JWT
 * must not keep its old powers). Throws AuthorizationError(403) with a Vietnamese reason.
 */
async function assertCanManage(db: DrizzleDb, actorId: string, target: { id: string; role: string | null }, change: UserChange) {
  const [actor] = await db
    .select({ id: users.id, role: users.role, status: users.status, deletedAt: users.deletedAt })
    .from(users)
    .where(eq(users.id, actorId))
    .limit(1);
  if (!actor || actor.deletedAt || actor.status === 'LOCKED') {
    throw new AuthorizationError('Bạn không có quyền quản lý tài khoản', 'FORBIDDEN');
  }
  const reason = checkUserManagement(actor, target, change);
  if (reason) throw new AuthorizationError(reason, 'FORBIDDEN');
}

// ─── Service functions ───────────────────────────────────────────────────────

/**
 * List active (non-deleted) users with pagination
 */
export async function listUsers(db: DrizzleDb, pagination: { limit: number; offset: number }): Promise<PaginatedUsers> {
  const [data, [{ total }]] = await Promise.all([
    db.query.users.findMany({
      where: { deletedAt: { isNull: true } },
      orderBy: (t, { desc }) => desc(t.createdAt),
      limit: pagination.limit,
      offset: pagination.offset,
    }),
    db.select({ total: count() }).from(users).where(isNull(users.deletedAt)),
  ]);

  return { data: data.map(toSafeUser), total };
}

/**
 * Get a single user by ID — throws NotFoundError if missing/deleted
 */
export async function getUserById(db: DrizzleDb, id: string): Promise<SafeUser> {
  const user = await db.query.users.findFirst({
    where: { id },
  });

  if (!user || user.deletedAt) throw new NotFoundError('User');

  return toSafeUser(user);
}

/**
 * Update a user (admin area). Role changes follow the rank rules — see user-rules.ts.
 * Changing a role also revokes the target's refresh token so the new role applies at next sign-in.
 */
export async function updateUser(db: DrizzleDb, id: string, input: UpdateUserInput, actorId: string): Promise<SafeUser> {
  const existing = await db.query.users.findFirst({
    where: { id },
  });

  if (!existing || existing.deletedAt) throw new NotFoundError('User');

  if (input.role !== undefined) {
    await assertCanManage(db, actorId, existing, { kind: 'role', role: input.role as string });
    const [roleRow] = await db
      .select({ slug: roles.slug })
      .from(roles)
      .where(eq(roles.slug, input.role as string))
      .limit(1);
    if (!roleRow) throw new NotFoundError('Role');
    if (!isAdminRole(input.role as string)) await ensureNotLastAdmin(db, existing);
  } else {
    // Profile fields only: same reach as a role change (rank strictly lower, never yourself).
    await assertCanManage(db, actorId, existing, { kind: 'role', role: 'user' });
  }

  const [updated] = await db
    .update(users)
    .set({
      ...buildPatch(input, ['name', 'role']),
      ...(input.role !== undefined && input.role !== existing.role ? { refreshToken: null } : {}),
    })
    .where(eq(users.id, id))
    .returning();

  return toSafeUser(updated);
}

/**
 * Lock or unlock a user account (admin only)
 */
export async function setUserLockStatus(db: DrizzleDb, id: string, locked: boolean, actorId: string): Promise<SafeUser> {
  const [existing] = await db.select().from(users).where(eq(users.id, id)).limit(1);
  if (!existing || existing.deletedAt) throw new NotFoundError('User');
  await assertCanManage(db, actorId, existing, { kind: locked ? 'lock' : 'unlock' });

  if (locked) {
    await ensureNotLastAdmin(db, existing);
  }

  const [updated] = await db
    .update(users)
    .set({
      status: locked ? 'LOCKED' : 'ACTIVE',
      lockedAt: locked ? new Date() : null,
      ...(locked ? { refreshToken: null } : {}),
      updatedAt: new Date(),
    })
    .where(eq(users.id, id))
    .returning();

  return toSafeUser(updated);
}

/**
 * Soft-delete a user (admin only — caller must check role before calling)
 */
export async function softDeleteUser(db: DrizzleDb, id: string, actorId: string): Promise<void> {
  const existing = await db.query.users.findFirst({
    where: { id },
  });

  if (!existing || existing.deletedAt) throw new NotFoundError('User');
  await assertCanManage(db, actorId, existing, { kind: 'delete' });

  await ensureNotLastAdmin(db, existing);

  await db.update(users).set({ deletedAt: new Date(), refreshToken: null }).where(eq(users.id, id));
}

/**
 * Everything the admin detail sheet shows about one account: profile, role, status,
 * order count + total spent (paid orders), wallet balance, last topups and mystery pulls.
 */
export async function getUserAdminDetail(db: DrizzleDb, id: string) {
  const [user] = await db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      phone: users.phone,
      avatar: users.avatar,
      detailedAddress: users.detailedAddress,
      provinceId: users.provinceId,
      districtId: users.districtId,
      wardId: users.wardId,
      role: users.role,
      status: users.status,
      lockedAt: users.lockedAt,
      walletBalance: users.walletBalance,
      createdAt: users.createdAt,
      updatedAt: users.updatedAt,
      deletedAt: users.deletedAt,
    })
    .from(users)
    .where(eq(users.id, id))
    .limit(1);
  if (!user || user.deletedAt) throw new NotFoundError('User');

  const [[orderStats], recentOrders, topups, pulls] = await Promise.all([
    db
      .select({
        count: count(),
        spent: sql<number>`coalesce(sum(case when ${orders.paymentStatus} = 'PAID' then ${orders.total} else 0 end), 0)`.mapWith(
          Number,
        ),
      })
      .from(orders)
      .where(and(eq(orders.userId, id), ne(orders.status, 'CANCELLED'))),
    db
      .select({
        id: orders.id,
        orderNumber: orders.orderNumber,
        total: orders.total,
        status: orders.status,
        createdAt: orders.createdAt,
      })
      .from(orders)
      .where(eq(orders.userId, id))
      .orderBy(desc(orders.createdAt))
      .limit(5),
    db
      .select({
        id: walletTopups.id,
        code: walletTopups.code,
        amount: walletTopups.amount,
        status: walletTopups.status,
        createdAt: walletTopups.createdAt,
      })
      .from(walletTopups)
      .where(eq(walletTopups.userId, id))
      .orderBy(desc(walletTopups.createdAt))
      .limit(5),
    db
      .select({
        id: mysteryPulls.id,
        cardName: mysteryPulls.cardName,
        cardRarity: mysteryPulls.cardRarity,
        pricePaid: mysteryPulls.pricePaid,
        createdAt: mysteryPulls.createdAt,
      })
      .from(mysteryPulls)
      .where(eq(mysteryPulls.userId, id))
      .orderBy(desc(mysteryPulls.createdAt))
      .limit(5),
  ]);

  const { deletedAt: _d, ...profile } = user;
  return {
    user: profile,
    orderCount: orderStats?.count ?? 0,
    totalSpent: orderStats?.spent ?? 0,
    recentOrders,
    topups,
    pulls,
  };
}

/** Move every holder of `fromRole` to `user` (used before deleting a custom role). Revokes their sessions. */
export async function moveRoleHoldersToUser(db: DrizzleDb, fromRole: string): Promise<number> {
  const moved = await db
    .update(users)
    .set({ role: 'user', refreshToken: null, updatedAt: new Date() })
    .where(eq(users.role, fromRole))
    .returning({ id: users.id });
  return moved.length;
}
