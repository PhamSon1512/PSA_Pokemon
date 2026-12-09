import { createRequestHandler } from 'react-router';
import { validateEnv } from './env-validator';

declare module 'react-router' {
  export interface AppLoadContext {
    cloudflare: {
      env: Cloudflare.Env;
      ctx: ExecutionContext;
    };
  }
}

const requestHandler = createRequestHandler(() => import('virtual:react-router/server-build'), import.meta.env.MODE);

/**
 * Content-Security-Policy for production. Inline scripts are still needed for React Router's
 * hydration payload, but everything else is pinned: no third-party scripts, no framing,
 * no plugin content, and network calls only to our own origin.
 */
const CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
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

export default {
  async fetch(request, env, ctx) {
    // Validate all required env vars / bindings before handling any request
    validateEnv(env);

    const response = await requestHandler(request, {
      cloudflare: { env, ctx },
    });

    const headers = new Headers(response.headers);
    headers.set('X-Content-Type-Options', 'nosniff');
    headers.set('X-Frame-Options', 'DENY');
    headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
    headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
    headers.set('Cross-Origin-Opener-Policy', 'same-origin');
    if (import.meta.env.PROD) {
      headers.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
      if ((headers.get('Content-Type') || '').includes('text/html')) headers.set('Content-Security-Policy', CSP);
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
