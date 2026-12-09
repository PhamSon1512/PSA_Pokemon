import { createRoute, z } from '@hono/zod-openapi';

const GradingItemInput = z.object({
  cardName: z.string().min(2),
  setName: z.string().min(1),
  cardNumber: z.string().optional(),
  language: z.string().optional().default('Japanese'),
  year: z.string().optional(),
  rarity: z.string().optional(),
  conditionNotes: z.string().optional(),
  frontImageKey: z.string().optional(),
  backImageKey: z.string().optional(),
});

export const createGradingSubmissionRoute = createRoute({
  method: 'post',
  path: '/grading/submissions',
  tags: ['Grading'],
  request: {
    body: {
      content: {
        'application/json': {
          schema: z.object({
            contactName: z.string().min(2),
            contactPhone: z.string().min(8),
            contactEmail: z.string().email().optional().or(z.literal('')),
            shippingAddress: z.string().min(5),
            shippingProvince: z.string().optional(),
            shippingDistrict: z.string().optional(),
            shippingWard: z.string().optional(),
            customerNote: z.string().optional(),
            items: z.array(GradingItemInput).max(20).optional(),
          }),
        },
      },
    },
  },
  responses: {
    201: { description: 'Created grading submission', content: { 'application/json': { schema: z.any() } } },
  },
});

export const listMyGradingSubmissionsRoute = createRoute({
  method: 'get',
  path: '/grading/submissions',
  tags: ['Grading'],
  responses: {
    200: { description: 'My submissions', content: { 'application/json': { schema: z.array(z.any()) } } },
  },
});

export const getMyGradingSubmissionRoute = createRoute({
  method: 'get',
  path: '/grading/submissions/{id}',
  tags: ['Grading'],
  request: { params: z.object({ id: z.string() }) },
  responses: {
    200: { description: 'Submission detail', content: { 'application/json': { schema: z.any() } } },
  },
});

export const submitGradingSubmissionRoute = createRoute({
  method: 'post',
  path: '/grading/submissions/{id}/submit',
  tags: ['Grading'],
  request: { params: z.object({ id: z.string() }) },
  responses: {
    200: { description: 'Submitted', content: { 'application/json': { schema: z.any() } } },
  },
});

export const cancelGradingSubmissionRoute = createRoute({
  method: 'post',
  path: '/grading/submissions/{id}/cancel',
  tags: ['Grading'],
  request: { params: z.object({ id: z.string() }) },
  responses: {
    200: { description: 'Cancelled', content: { 'application/json': { schema: z.any() } } },
  },
});

export const adminListGradingSubmissionsRoute = createRoute({
  method: 'get',
  path: '/admin/grading/submissions',
  tags: ['Admin Grading'],
  request: {
    query: z.object({
      status: z.string().optional(),
      search: z.string().optional(),
      cursor: z.string().optional(),
    }),
  },
  responses: {
    200: { description: 'List submissions', content: { 'application/json': { schema: z.any() } } },
  },
});

export const adminGetGradingSubmissionRoute = createRoute({
  method: 'get',
  path: '/admin/grading/submissions/{id}',
  tags: ['Admin Grading'],
  request: { params: z.object({ id: z.string() }) },
  responses: {
    200: { description: 'Submission detail', content: { 'application/json': { schema: z.any() } } },
  },
});

export const adminUpdateGradingStatusRoute = createRoute({
  method: 'patch',
  path: '/admin/grading/submissions/{id}/status',
  tags: ['Admin Grading'],
  request: {
    params: z.object({ id: z.string() }),
    body: {
      content: {
        'application/json': {
          schema: z.object({
            status: z.enum([
              'DRAFT',
              'SUBMITTED',
              'AWAITING_CARDS',
              'RECEIVED',
              'IN_REVIEW',
              'GRADED',
              'CERTIFIED',
              'RETURNING',
              'COMPLETED',
              'REJECTED',
              'CANCELLED',
              'NEEDS_INFO',
            ]),
            trackingCode: z.string().optional(),
            rejectReason: z.string().optional(),
            note: z.string().optional(),
          }),
        },
      },
    },
  },
  responses: {
    200: { description: 'Updated status', content: { 'application/json': { schema: z.any() } } },
  },
});

export const adminSetGradingFeeRoute = createRoute({
  method: 'patch',
  path: '/admin/grading/submissions/{id}/fee',
  tags: ['Admin Grading'],
  request: {
    params: z.object({ id: z.string() }),
    body: {
      content: {
        'application/json': {
          schema: z.object({
            serviceFee: z.number().int().nonnegative(),
            feePaid: z.boolean().optional(),
          }),
        },
      },
    },
  },
  responses: {
    200: { description: 'Fee updated', content: { 'application/json': { schema: z.any() } } },
  },
});

export const adminSetGradingItemGradeRoute = createRoute({
  method: 'patch',
  path: '/admin/grading/submissions/{id}/items/{itemId}/grade',
  tags: ['Admin Grading'],
  request: {
    params: z.object({ id: z.string(), itemId: z.string() }),
    body: {
      content: {
        'application/json': {
          schema: z.object({ itemGrade: z.string().min(1) }),
        },
      },
    },
  },
  responses: {
    200: { description: 'Item grade updated', content: { 'application/json': { schema: z.any() } } },
  },
});

export const adminCertifyGradingRoute = createRoute({
  method: 'post',
  path: '/admin/grading/submissions/{id}/certify',
  tags: ['Admin Grading'],
  request: { params: z.object({ id: z.string() }) },
  responses: {
    200: { description: 'Certified', content: { 'application/json': { schema: z.any() } } },
  },
});
