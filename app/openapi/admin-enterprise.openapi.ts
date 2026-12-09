import { createRoute, z } from '@hono/zod-openapi';

export const adminListUsersEnterpriseRoute = createRoute({
  method: 'get',
  path: '/admin/users',
  tags: ['Admin Users'],
  request: {
    query: z.object({
      limit: z.coerce.number().int().min(1).max(100).optional().default(50),
      offset: z.coerce.number().int().min(0).optional().default(0),
    }),
  },
  responses: {
    200: { description: 'Users list', content: { 'application/json': { schema: z.any() } } },
  },
});

export const adminUpdateUserRoleRoute = createRoute({
  method: 'patch',
  path: '/admin/users/{id}/role',
  tags: ['Admin Users'],
  request: {
    params: z.object({ id: z.string() }),
    body: { content: { 'application/json': { schema: z.object({ role: z.string().min(1) }) } } },
  },
  responses: {
    200: { description: 'Updated user role', content: { 'application/json': { schema: z.any() } } },
  },
});

export const adminToggleUserLockRoute = createRoute({
  method: 'patch',
  path: '/admin/users/{id}/lock',
  tags: ['Admin Users'],
  request: {
    params: z.object({ id: z.string() }),
    body: { content: { 'application/json': { schema: z.object({ locked: z.boolean() }) } } },
  },
  responses: {
    200: { description: 'Updated user lock status', content: { 'application/json': { schema: z.any() } } },
  },
});

// ─── Admin RBAC Roles & Permissions ──────────────────────────────────────────
export const adminListRolesRoute = createRoute({
  method: 'get',
  path: '/admin/roles',
  tags: ['Admin RBAC'],
  responses: { 200: { description: 'Roles', content: { 'application/json': { schema: z.array(z.any()) } } } },
});

export const adminCreateRoleRoute = createRoute({
  method: 'post',
  path: '/admin/roles',
  tags: ['Admin RBAC'],
  request: {
    body: {
      content: {
        'application/json': {
          schema: z.object({
            slug: z
              .string()
              .min(2)
              .max(50)
              .regex(/^[a-z0-9_-]+$/),
            name: z.string().min(2).max(100),
            description: z.string().max(300).optional(),
            parentSlug: z.string().optional(),
          }),
        },
      },
    },
  },
  responses: { 201: { description: 'Created role', content: { 'application/json': { schema: z.any() } } } },
});

export const adminDeleteRoleRoute = createRoute({
  method: 'delete',
  path: '/admin/roles/{slug}',
  tags: ['Admin RBAC'],
  request: { params: z.object({ slug: z.string() }) },
  responses: { 200: { description: 'Deleted', content: { 'application/json': { schema: z.object({ success: z.boolean() }) } } } },
});

export const adminListPermissionsRoute = createRoute({
  method: 'get',
  path: '/admin/permissions',
  tags: ['Admin RBAC'],
  responses: { 200: { description: 'All permissions', content: { 'application/json': { schema: z.array(z.any()) } } } },
});

export const adminGetRolePermissionsRoute = createRoute({
  method: 'get',
  path: '/admin/roles/{slug}/permissions',
  tags: ['Admin RBAC'],
  request: { params: z.object({ slug: z.string() }) },
  responses: { 200: { description: 'Role permissions', content: { 'application/json': { schema: z.array(z.any()) } } } },
});

export const adminAssignRolePermissionRoute = createRoute({
  method: 'post',
  path: '/admin/roles/{slug}/permissions',
  tags: ['Admin RBAC'],
  request: {
    params: z.object({ slug: z.string() }),
    body: { content: { 'application/json': { schema: z.object({ permissionId: z.string() }) } } },
  },
  responses: { 200: { description: 'Assigned', content: { 'application/json': { schema: z.object({ success: z.boolean() }) } } } },
});

export const adminRevokeRolePermissionRoute = createRoute({
  method: 'delete',
  path: '/admin/roles/{slug}/permissions/{permissionId}',
  tags: ['Admin RBAC'],
  request: { params: z.object({ slug: z.string(), permissionId: z.string() }) },
  responses: { 200: { description: 'Revoked', content: { 'application/json': { schema: z.object({ success: z.boolean() }) } } } },
});

// ─── Admin Audit Logs ────────────────────────────────────────────────────────
export const adminListAuditLogsRoute = createRoute({
  method: 'get',
  path: '/admin/audit-logs',
  tags: ['Admin Audit'],
  request: {
    query: z.object({
      resource: z.string().optional(),
      search: z.string().optional(),
      cursor: z.string().optional(),
      limit: z.coerce.number().optional(),
    }),
  },
  responses: { 200: { description: 'Audit logs', content: { 'application/json': { schema: z.any() } } } },
});
