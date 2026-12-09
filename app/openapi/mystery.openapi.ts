import { createRoute, z } from '@hono/zod-openapi';

const AnyJson = { 'application/json': { schema: z.any() } };
const ok = (description: string) => ({ 200: { description, content: AnyJson } });
const json = <T extends z.ZodTypeAny>(schema: T) => ({ body: { content: { 'application/json': { schema } } } });
const Id = z.string().min(1).max(64);
const Paging = {
  limit: z.coerce.number().int().min(1).max(200).optional(),
  offset: z.coerce.number().int().min(0).optional(),
};
const RARITY = z.enum(['COMMON', 'UNCOMMON', 'RARE', 'EPIC', 'LEGENDARY', 'SECRET']);
const isoDate = z.string().max(40).nullable().optional();

const PackBody = z.object({
  name: z.string().min(2).max(150),
  description: z.string().max(500).nullable().optional(),
  label: z.string().max(100).nullable().optional(),
  coverImageUrl: z.string().url().max(1000).nullable().optional(),
  /** 1-pull price. Optional when priceTiers is sent (then = the 1-pull tier). */
  price: z.number().int().positive().optional(),
  /** Price tiers: must include pulls = 1; max per open = largest tier. */
  priceTiers: z
    .array(z.object({ pulls: z.number().int().min(1).max(50), price: z.number().int().positive() }))
    .min(1)
    .max(8)
    .optional(),
  totalStock: z.number().int().min(0).max(10_000_000),
  /** Legacy; derived from priceTiers when those are sent. */
  maxPerOpen: z.number().int().min(1).max(50).optional(),
  status: z.enum(['DRAFT', 'ACTIVE', 'INACTIVE']).optional(),
  isFeatured: z.boolean().optional(),
  sortOrder: z.number().int().optional(),
  startsAt: isoDate,
  endsAt: isoDate,
});

const CardBody = z.object({
  name: z.string().min(1).max(200),
  rarity: RARITY,
  imageUrl: z.string().url().max(1000).nullable().optional(),
  description: z.string().max(1000).nullable().optional(),
  estimatedValue: z.number().int().min(0).nullable().optional(),
  weight: z.number().int().min(0).max(100_000_000),
  quantity: z.number().int().min(0).nullable().optional(),
  status: z.enum(['ACTIVE', 'INACTIVE']).optional(),
  sortOrder: z.number().int().optional(),
});

// ─── Public / customer ────────────────────────────────────────────────────────

export const listPublicPacksRoute = createRoute({
  method: 'get',
  path: '/mystery/packs',
  tags: ['Mystery'],
  summary: 'Active packs with cards and public odds (derived from the same weights used to draw)',
  responses: ok('Packs'),
});

export const getPublicPackRoute = createRoute({
  method: 'get',
  path: '/mystery/packs/{id}',
  tags: ['Mystery'],
  request: { params: z.object({ id: Id }) },
  responses: ok('Pack'),
});

export const openPackRoute = createRoute({
  method: 'post',
  path: '/mystery/packs/{id}/open',
  tags: ['Mystery'],
  summary:
    'Open one price tier: `quantity` = the tier pull count; the tier price is debited once, stock/pulls/collection in one atomic batch',
  request: { params: z.object({ id: Id }), ...json(z.object({ quantity: z.number().int().min(1).max(50) })) },
  responses: ok('Pull results'),
});

export const listMyCollectionRoute = createRoute({
  method: 'get',
  path: '/mystery/collection',
  tags: ['Mystery'],
  request: { query: z.object({ ...Paging, status: z.string().max(20).optional() }) },
  responses: ok('My won cards'),
});

export const listMyPullsRoute = createRoute({
  method: 'get',
  path: '/mystery/pulls',
  tags: ['Mystery'],
  request: { query: z.object(Paging) },
  responses: ok('My pull history'),
});

export const listMyDeliveriesRoute = createRoute({
  method: 'get',
  path: '/mystery/deliveries',
  tags: ['Mystery'],
  responses: ok('My delivery requests'),
});

export const createDeliveryRoute = createRoute({
  method: 'post',
  path: '/mystery/deliveries',
  tags: ['Mystery'],
  request: json(
    z.object({
      cardIds: z.array(Id).min(1).max(50),
      recipientName: z.string().min(2).max(100),
      recipientPhone: z.string().min(8).max(20),
      address: z.string().min(5).max(300),
      province: z.string().max(100).nullable().optional(),
      district: z.string().max(100).nullable().optional(),
      ward: z.string().max(100).nullable().optional(),
      customerNote: z.string().max(500).nullable().optional(),
    }),
  ),
  responses: { 201: { description: 'Created', content: AnyJson } },
});

export const cancelMyDeliveryRoute = createRoute({
  method: 'post',
  path: '/mystery/deliveries/{id}/cancel',
  tags: ['Mystery'],
  request: { params: z.object({ id: Id }) },
  responses: ok('Cancelled'),
});

// ─── Admin ────────────────────────────────────────────────────────────────────

export const adminListPacksRoute = createRoute({
  method: 'get',
  path: '/admin/mystery-packs',
  tags: ['Admin Mystery'],
  request: { query: z.object({ status: z.string().max(20).optional(), search: z.string().max(100).optional() }) },
  responses: ok('Packs'),
});

export const adminCreatePackRoute = createRoute({
  method: 'post',
  path: '/admin/mystery-packs',
  tags: ['Admin Mystery'],
  request: json(PackBody),
  responses: { 201: { description: 'Created', content: AnyJson } },
});

export const adminGetPackRoute = createRoute({
  method: 'get',
  path: '/admin/mystery-packs/{id}',
  tags: ['Admin Mystery'],
  request: { params: z.object({ id: Id }) },
  responses: ok('Pack detail with cards, rates and pull counts'),
});

export const adminUpdatePackRoute = createRoute({
  method: 'patch',
  path: '/admin/mystery-packs/{id}',
  tags: ['Admin Mystery'],
  request: { params: z.object({ id: Id }), ...json(PackBody.partial()) },
  responses: ok('Updated'),
});

export const adminDeletePackRoute = createRoute({
  method: 'delete',
  path: '/admin/mystery-packs/{id}',
  tags: ['Admin Mystery'],
  request: { params: z.object({ id: Id }) },
  responses: ok('Deleted'),
});

export const adminAddCardRoute = createRoute({
  method: 'post',
  path: '/admin/mystery-packs/{id}/cards',
  tags: ['Admin Mystery'],
  request: { params: z.object({ id: Id }), ...json(CardBody) },
  responses: { 201: { description: 'Created', content: AnyJson } },
});

export const adminUpdateCardRoute = createRoute({
  method: 'patch',
  path: '/admin/mystery-packs/{id}/cards/{cardId}',
  tags: ['Admin Mystery'],
  request: { params: z.object({ id: Id, cardId: Id }), ...json(CardBody.partial()) },
  responses: ok('Updated'),
});

export const adminDeleteCardRoute = createRoute({
  method: 'delete',
  path: '/admin/mystery-packs/{id}/cards/{cardId}',
  tags: ['Admin Mystery'],
  request: { params: z.object({ id: Id, cardId: Id }) },
  responses: ok('Deleted'),
});

export const adminSetWeightsRoute = createRoute({
  method: 'put',
  path: '/admin/mystery-packs/{id}/weights',
  tags: ['Admin Mystery'],
  request: {
    params: z.object({ id: Id }),
    ...json(z.object({ weights: z.array(z.object({ id: Id, weight: z.number().int().min(0).max(100_000_000) })).max(500) })),
  },
  responses: ok('Pack detail'),
});

export const adminListPullsRoute = createRoute({
  method: 'get',
  path: '/admin/mystery-pulls',
  tags: ['Admin Mystery'],
  request: { query: z.object({ ...Paging, packId: z.string().max(64).optional() }) },
  responses: ok('Pull log'),
});

export const adminListDeliveriesRoute = createRoute({
  method: 'get',
  path: '/admin/deliveries',
  tags: ['Admin Mystery'],
  request: { query: z.object({ ...Paging, status: z.string().max(20).optional(), search: z.string().max(100).optional() }) },
  responses: ok('Delivery requests'),
});

export const adminUpdateDeliveryRoute = createRoute({
  method: 'post',
  path: '/admin/deliveries/{id}/status',
  tags: ['Admin Mystery'],
  request: {
    params: z.object({ id: Id }),
    ...json(
      z.object({
        status: z.enum(['PENDING', 'CONFIRMED', 'PACKING', 'SHIPPED', 'DELIVERED', 'CANCELLED']),
        carrier: z.string().max(100).nullable().optional(),
        trackingCode: z.string().max(100).nullable().optional(),
        adminNote: z.string().max(500).nullable().optional(),
        reason: z.string().max(300).nullable().optional(),
      }),
    ),
  },
  responses: ok('Updated'),
});
