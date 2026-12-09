import type { Route } from './+types/logout';
import { eq } from 'drizzle-orm';
import { getDb } from '~/.server/db';
import { verifyJwt } from '~/.server/jwt';
import { clearAuthCookies, parseCookie, REFRESH_TOKEN_COOKIE } from '~/.server/session';
import { users } from '~/models';

/**
 * Signs out server-side: revokes the stored refresh token (so a copied cookie cannot mint new sessions)
 * and clears the auth cookies (the refresh token is HttpOnly, so JS cannot remove it).
 */
export async function action({ request, context }: Route.ActionArgs) {
  const refresh = parseCookie(request.headers.get('Cookie'), REFRESH_TOKEN_COOKIE);
  if (refresh) {
    try {
      const payload = await verifyJwt(refresh, context.cloudflare.env.JWT_SECRET, 'refresh');
      await getDb(context).update(users).set({ refreshToken: null }).where(eq(users.id, payload.sub));
    } catch {
      // Expired/invalid token: nothing to revoke.
    }
  }
  const headers = new Headers();
  clearAuthCookies().forEach((c) => headers.append('Set-Cookie', c));
  return new Response(null, { status: 204, headers });
}
