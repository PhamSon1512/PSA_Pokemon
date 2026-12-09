import type { AppLoadContext } from 'react-router';
import type { AuthUser } from './types';
import { redirect } from 'react-router';
import { eq } from 'drizzle-orm';
import { refreshAccessToken } from '~/.server/services';
import { effectiveRole, isAdminRole, isSuperadmin } from '~/lib/roles';
import { users } from '~/models';
import { roleCanEnterAdmin, staffMayUse } from './admin-access';
import { getDb } from './db';
import { verifyJwt } from './jwt';
import { enforce, ensurePolicies, httpMethodToAct, isPoliciesLoaded, normaliseResource } from './rbac';
import { forbidden, unauthorized } from './response';
import { buildAuthCookies, clearAuthCookies, parseCookie, REFRESH_TOKEN_COOKIE, TOKEN_COOKIE } from './session';

export type { AuthUser };

/** Result returned by requireAuthSession when a token was silently refreshed */
export type AuthSessionResult = {
  user: AuthUser;
  /** Forward these headers in your loader response so the browser updates the access-token cookie */
  headers: Headers | null;
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

/** Map a verified JWT payload to an AuthUser — single source of truth for the mapping */
function payloadToAuthUser(payload: { sub: string; email: string; role: string }): AuthUser {
  return { id: payload.sub, email: payload.email, role: payload.role };
}

// ─── API route guard ──────────────────────────────────────────────────────────
// Used by /api/* routes that receive an Authorization: Bearer header.

/**
 * Verify Bearer token AND ensure RBAC policies are loaded from DB.
 *
 * Combining both into one call ensures:
 *  1. Token is valid before any DB policy work
 *  2. Policies are always warm when requirePermission() is called next
 *  3. ensurePolicies() is a no-op if cache is already populated (fast path)
 *
 * Throws Response(401) on auth failure — callers never need to check the return type.
 */
export async function requireAuth(request: Request, context: AppLoadContext): Promise<AuthUser> {
  const { env } = context.cloudflare;
  const authHeader = request.headers.get('Authorization');
  if (!authHeader?.startsWith('Bearer ')) throw unauthorized();

  const token = authHeader.slice(7);
  try {
    // Enforce access-token type — prevents refresh tokens from being used as Bearer tokens
    const payload = await verifyJwt(token, env.JWT_SECRET, 'access');

    // Warm RBAC cache — only creates DB connection when cache is cold (first request per isolate).
    // isPoliciesLoaded() is a pure O(1) variable check — zero overhead on hot path.
    if (!isPoliciesLoaded()) await ensurePolicies(getDb(context));

    return payloadToAuthUser(payload);
  } catch (err) {
    // Re-throw Response errors (e.g. from ensurePolicies internals) as-is
    if (err instanceof Response) throw err;
    throw unauthorized('Token invalid or expired');
  }
}

// ─── RBAC permission guard ─────────────────────────────────────────────────────

/**
 * Check if the authenticated user's role has permission to perform the
 * request's HTTP method on the request's path.
 *
 * Derives resource + action from the live Request — no manual string wrangling.
 * Requires requireAuth() (or ensurePolicies()) to have been called first.
 *
 * @throws Response(403) if access is denied
 *
 * @example
 * const user = await requireAuth(request, env);
 * requirePermission(user, request);
 */
export function requirePermission(user: AuthUser, request: Request): void {
  const { pathname } = new URL(request.url);
  const resource = normaliseResource(pathname);
  const action = httpMethodToAct(request.method);

  if (!enforce(user.role, resource, action)) {
    throw forbidden(`Role '${user.role}' cannot ${action} ${resource}`);
  }
}

/**
 * Check permission for an explicit resource path + HTTP method
 * instead of deriving them from the live request.
 *
 * Useful when the check target differs from the current route
 * (e.g. checking a related resource during an action).
 *
 * @example
 * requirePermissionFor(user, '/api/users/:id', 'PATCH');
 */
export function requirePermissionFor(user: AuthUser, resource: string, action: string): void {
  if (!enforce(user.role, resource, action)) {
    throw forbidden(`Role '${user.role}' cannot ${action} ${resource}`);
  }
}

/**
 * Guard: require the "admin" role slug specifically.
 * Retained for quick bootstrapping — admin slug is still a convention, not hardcoded behaviour.
 */
export function requireAdmin(user: AuthUser): void {
  // 403 Forbidden — user IS authenticated but lacks the admin role
  if (!isAdminRole(user.role)) throw forbidden('Admin access required');
}

// ─── SSR page guard ───────────────────────────────────────────────────────────
// Used by server-side loaders/actions. Reads tokens from cookies.
// Silently refreshes expired access tokens using the refresh token.
// Redirects to /login if refresh fails or no tokens present.

export async function requireAuthSession(request: Request, context: AppLoadContext): Promise<AuthSessionResult> {
  const { env } = context.cloudflare;
  const cookieHeader = request.headers.get('Cookie');

  const token = parseCookie(cookieHeader, TOKEN_COOKIE);
  const refreshToken = parseCookie(cookieHeader, REFRESH_TOKEN_COOKIE);

  if (!token) throw redirect('/login');

  try {
    const payload = await verifyJwt(token, env.JWT_SECRET, 'access');
    const db = getDb(context);
    // Warm RBAC cache — skip DB creation if already loaded
    if (!isPoliciesLoaded()) await ensurePolicies(db);
    // Status/role from the DB: a locked/deleted account is signed out now, a demoted admin loses admin views now.
    const [row] = await db
      .select({ role: users.role, status: users.status, deletedAt: users.deletedAt })
      .from(users)
      .where(eq(users.id, payload.sub))
      .limit(1);
    const role = effectiveRole(row);
    if (!role) {
      const cleared = new Headers();
      clearAuthCookies().forEach((c) => cleared.append('Set-Cookie', c));
      throw redirect('/login', { headers: cleared });
    }
    return { user: { ...payloadToAuthUser(payload), role }, headers: null };
  } catch (err) {
    if (err instanceof Response) throw err;
    // Access token expired → try silent refresh
    if (!refreshToken) throw redirect('/login');

    try {
      const db = getDb(context);
      const { token: newToken, refreshToken: newRefreshToken } = await refreshAccessToken(db, env.JWT_SECRET, refreshToken);

      const headers = new Headers();
      buildAuthCookies(newToken, newRefreshToken).forEach((c) => headers.append('Set-Cookie', c));

      const newPayload = await verifyJwt(newToken, env.JWT_SECRET, 'access');

      // Warm RBAC cache with the fresh DB connection
      await ensurePolicies(db);

      return { user: payloadToAuthUser(newPayload), headers };
    } catch {
      const responseHeaders = new Headers();
      clearAuthCookies().forEach((c) => responseHeaders.append('Set-Cookie', c));
      throw redirect('/login', { headers: responseHeaders });
    }
  }
}

/** "/admin/orders/123.data" → "/admin/orders/123"; null for non-admin URLs. */
function adminPagePath(pathname: string): string | null {
  const p =
    pathname
      .replace(/\.data$/, '')
      .replace(/\/_index$/, '')
      .replace(/\/+$/, '') || '/';
  return p === '/admin' || p.startsWith('/admin/') ? p : null;
}

/**
 * SSR guard for admin pages. Authenticates the session, then requires RBAC access to the admin API area.
 * Every admin loader/action MUST call this itself — a parent layout loader does not protect child loaders.
 * Non-admin users are sent to /login (redirect() takes no 403 status).
 */
export async function requireAdminSession(request: Request, context: AppLoadContext): Promise<AuthSessionResult> {
  const result = await requireAuthSession(request, context);
  const db = getDb(context);
  // Role/status from the DB so demoting or locking an admin takes effect on the next page load.
  const [row] = await db
    .select({ role: users.role, status: users.status, deletedAt: users.deletedAt })
    .from(users)
    .where(eq(users.id, result.user.id))
    .limit(1);
  const role = effectiveRole(row);
  await ensurePolicies(db);
  if (!role || !roleCanEnterAdmin(role)) {
    throw redirect('/login', result.headers ? { headers: result.headers } : undefined);
  }
  // Custom staff roles: only the sections their permissions cover (admin/superadmin unchanged).
  if (!isAdminRole(role)) {
    const path = adminPagePath(new URL(request.url).pathname);
    const method = request.method.toUpperCase();
    const intent = method === 'GET' || method === 'HEAD' ? null : await readIntent(request);
    if (path && !staffMayUse(role, path, method, intent)) {
      throw redirect('/admin', result.headers ? { headers: result.headers } : undefined);
    }
  }
  return { ...result, user: { ...result.user, role } };
}

/** The `intent` field of a page action, read from a clone so the action can still read the body. */
async function readIntent(request: Request): Promise<string | null> {
  try {
    const type = request.headers.get('Content-Type') ?? '';
    if (type.includes('application/json')) {
      const body = (await request.clone().json()) as { intent?: unknown };
      return typeof body?.intent === 'string' ? body.intent : null;
    }
    if (type.includes('form')) {
      const v = (await request.clone().formData()).get('intent');
      return typeof v === 'string' ? v : null;
    }
  } catch {
    // Unreadable body: treated as a plain update.
  }
  return null;
}

/**
 * Superadmin check that trusts the DATABASE, not the JWT: a demoted account's still-valid
 * access token must not keep superadmin powers. Throws a 403 Response.
 */
export async function requireSuperadmin(db: any, user: { id: string }): Promise<void> {
  const [row] = await db
    .select({ role: users.role, status: users.status, deletedAt: users.deletedAt })
    .from(users)
    .where(eq(users.id, user.id))
    .limit(1);
  if (!row || row.deletedAt || row.status === 'LOCKED' || !isSuperadmin(row.role)) {
    throw forbidden('Chỉ quản trị hệ thống được thực hiện thao tác này');
  }
}

/** SSR guard for superadmin-only admin pages. Admins are sent back to /admin. */
export async function requireSuperadminSession(request: Request, context: AppLoadContext): Promise<AuthSessionResult> {
  const result = await requireAdminSession(request, context);
  try {
    await requireSuperadmin(getDb(context), result.user);
  } catch {
    throw redirect('/admin', result.headers ? { headers: result.headers } : undefined);
  }
  return result;
}

/**
 * Optional SSR session: returns the user id from a valid access-token cookie, or null for guests.
 * Never redirects and never refreshes — for public pages that only personalise (e.g. wallet balance).
 */
export async function getOptionalUserId(request: Request, context: AppLoadContext): Promise<string | null> {
  const token = parseCookie(request.headers.get('Cookie'), TOKEN_COOKIE);
  if (!token) return null;
  try {
    const payload = await verifyJwt(token, context.cloudflare.env.JWT_SECRET, 'access');
    return payload.sub ?? null;
  } catch {
    return null;
  }
}

/**
 * True when the browser still holds a usable session: a valid access token, or a refresh
 * cookie the next request can rotate. The auth cookies are HttpOnly, so the client asks the
 * server instead of reading document.cookie. No DB read.
 */
export async function hasSession(request: Request, context: AppLoadContext): Promise<boolean> {
  if (await getOptionalUserId(request, context)) return true;
  return !!parseCookie(request.headers.get('Cookie'), REFRESH_TOKEN_COOKIE);
}
