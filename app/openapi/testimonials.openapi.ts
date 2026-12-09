import { createRoute, z } from '@hono/zod-openapi';
import { defaultResponses, jsonContent } from '~/lib/openapi';

export const TestimonialSchema = z.object({
  id: z.string(),
  name: z.string(),
  avatarUrl: z.string().nullable().optional(),
  role: z.string().nullable().optional(),
  content: z.string(),
  rating: z.number().int().min(1).max(5),
  sortOrder: z.number().int(),
  isVisible: z.boolean(),
  createdAt: z.string().or(z.date()),
  updatedAt: z.string().or(z.date()).nullable().optional(),
});

export const getPublicTestimonialsRoute = createRoute({
  method: 'get',
  path: '/testimonials',
  tags: ['Public Testimonials'],
  summary: 'List visible testimonials for homepage',
  responses: {
    200: jsonContent(z.array(TestimonialSchema), 'List of visible testimonials'),
    ...defaultResponses,
  },
});

export const adminListTestimonialsRoute = createRoute({
  method: 'get',
  path: '/admin/testimonials',
  tags: ['Admin Testimonials'],
  summary: 'Admin list all testimonials',
  security: [{ BearerAuth: [] }],
  responses: {
    200: jsonContent(z.array(TestimonialSchema), 'All testimonials'),
    ...defaultResponses,
  },
});

export const adminCreateTestimonialRoute = createRoute({
  method: 'post',
  path: '/admin/testimonials',
  tags: ['Admin Testimonials'],
  summary: 'Create a testimonial',
  security: [{ BearerAuth: [] }],
  request: {
    body: {
      content: {
        'application/json': {
          schema: z.object({
            name: z.string().min(1),
            avatarUrl: z.string().optional().nullable(),
            role: z.string().optional().nullable(),
            content: z.string().min(1),
            rating: z.number().int().min(1).max(5).default(5),
            sortOrder: z.number().int().default(0),
            isVisible: z.boolean().default(true),
          }),
        },
      },
    },
  },
  responses: {
    201: jsonContent(TestimonialSchema, 'Created testimonial'),
    ...defaultResponses,
  },
});

export const adminUpdateTestimonialRoute = createRoute({
  method: 'patch',
  path: '/admin/testimonials/{id}',
  tags: ['Admin Testimonials'],
  summary: 'Update a testimonial',
  security: [{ BearerAuth: [] }],
  request: {
    params: z.object({ id: z.string() }),
    body: {
      content: {
        'application/json': {
          schema: z.object({
            name: z.string().min(1).optional(),
            avatarUrl: z.string().optional().nullable(),
            role: z.string().optional().nullable(),
            content: z.string().min(1).optional(),
            rating: z.number().int().min(1).max(5).optional(),
            sortOrder: z.number().int().optional(),
            isVisible: z.boolean().optional(),
          }),
        },
      },
    },
  },
  responses: {
    200: jsonContent(TestimonialSchema, 'Updated testimonial'),
    ...defaultResponses,
  },
});

export const adminDeleteTestimonialRoute = createRoute({
  method: 'delete',
  path: '/admin/testimonials/{id}',
  tags: ['Admin Testimonials'],
  summary: 'Delete a testimonial',
  security: [{ BearerAuth: [] }],
  request: {
    params: z.object({ id: z.string() }),
  },
  responses: {
    200: jsonContent(z.object({ success: z.boolean() }), 'Deleted successfully'),
    ...defaultResponses,
  },
});

export const adminReorderTestimonialsRoute = createRoute({
  method: 'patch',
  path: '/admin/testimonials/reorder',
  tags: ['Admin Testimonials'],
  summary: 'Reorder testimonials',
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
  getPublicTestimonialsRoute,
  adminListTestimonialsRoute,
  adminCreateTestimonialRoute,
  adminUpdateTestimonialRoute,
  adminDeleteTestimonialRoute,
  adminReorderTestimonialsRoute,
];

export default routes;
