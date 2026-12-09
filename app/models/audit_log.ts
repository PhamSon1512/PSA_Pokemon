import { createId } from '@paralleldrive/cuid2';
import { index, integer, sqliteTable as table, text } from 'drizzle-orm/sqlite-core';
import { users } from './user';

export const auditLogs = table(
  'audit_logs',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => createId()),
    actorId: text('actor_id').references(() => users.id, { onDelete: 'set null' }),
    actorEmail: text('actor_email'),
    action: text('action').notNull(), // e.g. 'user.lock', 'role.assign_permission', 'sepay.webhook_paid', 'order.status'
    resource: text('resource').notNull(), // e.g. 'users', 'roles', 'orders', 'settings'
    resourceId: text('resource_id'),
    summary: text('summary').notNull(),
    metadata: text('metadata'), // JSON string
    ip: text('ip'),
    createdAt: integer('created_at', { mode: 'timestamp' })
      .notNull()
      .$default(() => new Date()),
  },
  (t) => [
    index('audit_logs_actor_idx').on(t.actorId),
    index('audit_logs_resource_idx').on(t.resource),
    index('audit_logs_created_at_idx').on(t.createdAt),
  ],
);

export type AuditLog = typeof auditLogs.$inferSelect;
