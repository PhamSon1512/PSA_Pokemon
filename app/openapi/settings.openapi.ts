import { createRoute, z } from '@hono/zod-openapi';
import { defaultResponses, jsonContent } from '~/lib/openapi';

// ─── Response schemas ─────────────────────────────────────────────────────────

export const SiteSettingsSchema = z.object({
  site: z.object({
    name: z.string(),
    tagline: z.string(),
    description: z.string(),
    logoUrl: z.string(),
    heroTitle: z.string(),
    heroSubtitle: z.string(),
    domain: z.string(),
  }),
  footer: z.object({
    phone: z.string(),
    email: z.string(),
    address: z.string(),
    facebook: z.string(),
    zalo: z.string(),
    youtube: z.string(),
  }),
  chat: z.object({
    zalo: z.object({ enabled: z.boolean(), url: z.string() }),
    messenger: z.object({ enabled: z.boolean(), url: z.string() }),
  }),
  grading: z.object({
    slaDays: z.number(),
  }),
  testimonials: z.object({
    minRating: z.number(),
  }),
});

export const adminGetSettingsRoute = createRoute({
  method: 'get',
  path: '/admin/settings',
  tags: ['Admin Settings'],
  summary: 'Get site settings (admin)',
  security: [{ BearerAuth: [] }],
  responses: {
    200: jsonContent(SiteSettingsSchema, 'Site settings structured object'),
    ...defaultResponses,
  },
});

export const adminUpdateSettingsRoute = createRoute({
  method: 'patch',
  path: '/admin/settings',
  tags: ['Admin Settings'],
  summary: 'Update settings by key-value updates map',
  security: [{ BearerAuth: [] }],
  request: {
    body: {
      content: {
        'application/json': {
          schema: z.object({
            updates: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).refine(
              (updates) => {
                for (const [key, value] of Object.entries(updates)) {
                  if (typeof value === 'string' && value.trim() !== '') {
                    const lowerKey = key.toLowerCase();
                    const isUrlField =
                      lowerKey.endsWith('.url') ||
                      lowerKey.endsWith('.domain') ||
                      lowerKey.endsWith('logourl') ||
                      lowerKey.endsWith('.facebook') ||
                      lowerKey.endsWith('.zalo') ||
                      lowerKey.endsWith('.youtube');
                    if (isUrlField && !value.startsWith('https://')) {
                      return false;
                    }
                  }
                }
                return true;
              },
              { message: 'URL trong settings phải bắt đầu bằng https://' },
            ),
          }),
        },
      },
    },
  },
  responses: {
    200: jsonContent(SiteSettingsSchema, 'Updated site settings'),
    ...defaultResponses,
  },
});

export const adminInvalidateSettingsCacheRoute = createRoute({
  method: 'post',
  path: '/admin/settings/invalidate-cache',
  tags: ['Admin Settings'],
  summary: 'Invalidate memory cache of settings',
  security: [{ BearerAuth: [] }],
  responses: {
    200: jsonContent(z.object({ success: z.boolean() }), 'Cache invalidated'),
    ...defaultResponses,
  },
});

const routes = [adminGetSettingsRoute, adminUpdateSettingsRoute, adminInvalidateSettingsCacheRoute];

export default routes;
