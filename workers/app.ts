import { createRequestHandler } from 'react-router';
import { validateEnv } from './env-validator';

declare module 'react-router' {
  export interface AppLoadContext {
    cloudflare: {
      env: Cloudflare.Env;
      ctx: ExecutionContext;
    };
    /** Per-request nonce for the Content-Security-Policy (production only). */
    cspNonce?: string;
  }
}

const requestHandler = createRequestHandler(() => import('virtual:react-router/server-build'), import.meta.env.MODE);

/**
 * Content-Security-Policy for production. Scripts run only from our origin or with this
 * request's nonce (React Router hydration, next-themes): an injected inline script is blocked.
 * No third-party scripts, no framing, no plugin content, network calls only to our own origin.
 */
const buildCsp = (nonce: string) =>
  [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}'`,
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' data: https://fonts.gstatic.com",
    "img-src 'self' data: blob: https:",
    "media-src 'self' https:",
    "connect-src 'self'",
    'frame-src https://www.youtube.com https://www.youtube-nocookie.com',
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "object-src 'none'",
    'upgrade-insecure-requests',
  ].join('; ');

const makeNonce = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))));

const UNSAFE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/**
 * CSRF guard: auth lives in cookies, so a state-changing request must come from our own pages.
 * Browsers always send Origin on cross-site POST/PUT/PATCH/DELETE (and Sec-Fetch-Site on modern ones).
 * Server-to-server callers (no Origin, no Sec-Fetch-Site) are not browsers and carry no cookies.
 */
function isCrossSiteWrite(request: Request): boolean {
  if (!UNSAFE_METHODS.has(request.method.toUpperCase())) return false;
  const origin = request.headers.get('Origin');
  if (origin) return origin !== new URL(request.url).origin;
  const site = request.headers.get('Sec-Fetch-Site');
  return site === 'cross-site';
}

export default {
  async fetch(request, env, ctx) {
    // Validate all required env vars / bindings before handling any request
    validateEnv(env);

    if (isCrossSiteWrite(request)) {
      return new Response('Forbidden', { status: 403, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
    }

    const nonce = makeNonce();
    const response = await requestHandler(request, {
      cloudflare: { env, ctx },
      cspNonce: nonce,
    });

    const headers = new Headers(response.headers);
    headers.set('X-Content-Type-Options', 'nosniff');
    headers.set('X-Frame-Options', 'DENY');
    headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
    headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
    headers.set('Cross-Origin-Opener-Policy', 'same-origin');
    if (import.meta.env.PROD) {
      headers.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
      if ((headers.get('Content-Type') || '').includes('text/html')) headers.set('Content-Security-Policy', buildCsp(nonce));
    }
    // API responses carry personal data (wallet, orders): never let shared caches keep them.
    if (new URL(request.url).pathname.startsWith('/api/') && !headers.has('Cache-Control')) {
      headers.set('Cache-Control', 'no-store');
    }

    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  },
  async scheduled(_controller, env, ctx) {
    validateEnv(env);
    ctx.waitUntil(
      (async () => {
        const sevenDaysAgoSec = Math.floor((Date.now() - 7 * 24 * 60 * 60 * 1000) / 1000);
        await env.DB.prepare(`UPDATE orders SET status = 'DELIVERED' WHERE status = 'SHIPPED' AND created_at < ?`)
          .bind(sevenDaysAgoSec)
          .run();
      })(),
    );
  },
} satisfies ExportedHandler<Cloudflare.Env>;
