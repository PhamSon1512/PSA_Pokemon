import { createRoute, z } from '@hono/zod-openapi';
import { defaultResponses, jsonContent } from '~/lib/openapi';

export const FeaturedItemSchema = z.object({
  id: z.string(),
  type: z.enum(['product', 'card']),
  refId: z.string(),
  sortOrder: z.number().int(),
  section: z.string(),
  createdAt: z.string().or(z.date()),
  item: z.any().optional().nullable(),
});

export const getPublicFeaturedItemsRoute = createRoute({
  method: 'get',
  path: '/featured-items',
  tags: ['Public Featured Items'],
  summary: 'List featured items by section',
  request: {
    query: z.object({
      section: z.string().optional().default('homepage'),
    }),
  },
  responses: {
    200: jsonContent(z.array(FeaturedItemSchema), 'Featured items for section'),
    ...defaultResponses,
  },
});

export const adminListFeaturedItemsRoute = createRoute({
  method: 'get',
  path: '/admin/featured-items',
  tags: ['Admin Featured Items'],
  summary: 'List all featured items for admin',
  security: [{ BearerAuth: [] }],
  request: {
    query: z.object({
      section: z.string().optional().default('homepage'),
    }),
  },
  responses: {
    200: jsonContent(z.array(FeaturedItemSchema), 'List of featured items'),
    ...defaultResponses,
  },
});

export const adminCreateFeaturedItemRoute = createRoute({
  method: 'post',
  path: '/admin/featured-items',
  tags: ['Admin Featured Items'],
  summary: 'Add an item to featured list',
  security: [{ BearerAuth: [] }],
  request: {
    body: {
      content: {
        'application/json': {
          schema: z.object({
            type: z.enum(['product', 'card']),
            refId: z.string().min(1),
            section: z.string().optional().default('homepage'),
            sortOrder: z.number().int().optional().default(0),
          }),
        },
      },
    },
  },
  responses: {
    201: jsonContent(FeaturedItemSchema, 'Featured item created'),
    ...defaultResponses,
  },
});

export const adminDeleteFeaturedItemRoute = createRoute({
  method: 'delete',
  path: '/admin/featured-items/{id}',
  tags: ['Admin Featured Items'],
  summary: 'Remove an item from featured list',
  security: [{ BearerAuth: [] }],
  request: {
    params: z.object({ id: z.string() }),
  },
  responses: {
    200: jsonContent(z.object({ success: z.boolean() }), 'Removed successfully'),
    ...defaultResponses,
  },
});

export const adminReorderFeaturedItemsRoute = createRoute({
  method: 'patch',
  path: '/admin/featured-items/reorder',
  tags: ['Admin Featured Items'],
  summary: 'Reorder featured items',
  security: [{ BearerAuth: [] }],
  request: {
    body: {
      content: {
        'application/json': {
          schema: z.object({
            items: z.array(z.object({ id: z.string(), sortOrder: z.number().int() })),
          }),
        },
      },
    },
  },
  responses: {
    200: jsonContent(z.object({ success: z.boolean() }), 'Reordered successfully'),
    ...defaultResponses,
  },
});

const routes = [
  getPublicFeaturedItemsRoute,
  adminListFeaturedItemsRoute,
  adminCreateFeaturedItemRoute,
  adminDeleteFeaturedItemRoute,
  adminReorderFeaturedItemsRoute,
];

export default routes;
