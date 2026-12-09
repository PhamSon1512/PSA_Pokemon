import type { Route } from './+types/logout';
import { clearAuthCookies } from '~/.server/session';

/** Clears the auth cookies server-side (the refresh token is HttpOnly, so JS cannot remove it). */
export async function action(_: Route.ActionArgs) {
  const headers = new Headers();
  clearAuthCookies().forEach((c) => headers.append('Set-Cookie', c));
  return new Response(null, { status: 204, headers });
}
