import { createRoute, z } from '@hono/zod-openapi';

export const globalSearchRoute = createRoute({
  method: 'get',
  path: '/search',
  tags: ['Search'],
  summary: 'Global search across mystery-pack cards, products, graded cards and blog posts',
  request: {
    query: z.object({
      q: z.string().optional().default(''),
      limit: z.coerce.number().int().min(1).max(20).optional().default(5),
    }),
  },
  responses: {
    200: {
      description: 'Search results grouped by entity',
      content: {
        'application/json': {
          schema: z.object({
            query: z.string(),
            products: z.array(
              z.object({
                id: z.string(),
                name: z.string(),
                slug: z.string(),
                price: z.number(),
                image: z.string().nullable(),
              }),
            ),
            cards: z.array(
              z.object({
                id: z.string(),
                certNumber: z.string(),
                cardName: z.string(),
                itemGrade: z.string().nullable(),
                image: z.string().nullable(),
              }),
            ),
            mysteryCards: z.array(
              z.object({
                id: z.string(),
                name: z.string(),
                rarity: z.string(),
                image: z.string().nullable(),
                packName: z.string(),
              }),
            ),
            posts: z.array(
              z.object({
                id: z.string(),
                title: z.string(),
                slug: z.string(),
                excerpt: z.string().nullable(),
              }),
            ),
          }),
        },
      },
    },
  },
});

export const getRelatedProductsRoute = createRoute({
  method: 'get',
  path: '/products/{slug}/related',
  tags: ['Products'],
  summary: 'Get related active products by product slug',
  request: {
    params: z.object({ slug: z.string() }),
    query: z.object({ limit: z.coerce.number().int().min(1).max(12).optional().default(6) }),
  },
  responses: {
    200: {
      description: 'List of related products',
      content: {
        'application/json': {
          schema: z.array(z.any()),
        },
      },
    },
  },
});
