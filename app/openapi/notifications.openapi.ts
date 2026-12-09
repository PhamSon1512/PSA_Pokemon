import { createRoute, z } from '@hono/zod-openapi';
import { defaultResponses, jsonContent } from '~/lib/openapi';

export const NotificationSchema = z.object({
  id: z.string(),
  userId: z.string(),
  type: z.string(),
  refType: z.string().nullable().optional(),
  refId: z.string().nullable().optional(),
  title: z.string(),
  body: z.string(),
  readAt: z.string().or(z.date()).nullable().optional(),
  createdAt: z.string().or(z.date()),
});

export const listNotificationsRoute = createRoute({
  method: 'get',
  path: '/notifications',
  tags: ['Notifications'],
  summary: 'List my notifications',
  security: [{ BearerAuth: [] }],
  responses: {
    200: jsonContent(z.array(NotificationSchema), 'User notifications'),
    ...defaultResponses,
  },
});

export const markNotificationReadRoute = createRoute({
  method: 'patch',
  path: '/notifications/{id}/read',
  tags: ['Notifications'],
  summary: 'Mark a notification as read',
  security: [{ BearerAuth: [] }],
  request: {
    params: z.object({ id: z.string() }),
  },
  responses: {
    200: jsonContent(NotificationSchema.nullable(), 'Updated notification'),
    ...defaultResponses,
  },
});

export const markAllNotificationsReadRoute = createRoute({
  method: 'post',
  path: '/notifications/read-all',
  tags: ['Notifications'],
  summary: 'Mark all notifications as read',
  security: [{ BearerAuth: [] }],
  responses: {
    200: jsonContent(z.object({ success: z.boolean() }), 'Marked all as read'),
    ...defaultResponses,
  },
});

export const adminSendNotificationRoute = createRoute({
  method: 'post',
  path: '/admin/notifications',
  tags: ['Admin Notifications'],
  summary: 'Send a notification to a user',
  security: [{ BearerAuth: [] }],
  request: {
    body: {
      content: {
        'application/json': {
          schema: z.object({
            userId: z.string().min(1),
            type: z.string().min(1),
            title: z.string().min(1),
            body: z.string().min(1),
            refType: z.string().optional(),
            refId: z.string().optional(),
          }),
        },
      },
    },
  },
  responses: {
    201: jsonContent(NotificationSchema, 'Created notification'),
    ...defaultResponses,
  },
});

const routes = [listNotificationsRoute, markNotificationReadRoute, markAllNotificationsReadRoute, adminSendNotificationRoute];

export default routes;
