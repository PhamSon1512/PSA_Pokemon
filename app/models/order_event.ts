import { createId } from '@paralleldrive/cuid2';
import { index, integer, sqliteTable as table, text } from 'drizzle-orm/sqlite-core';
import { orders } from './order';
import { users } from './user';

export const orderEvents = table(
  'order_events',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => createId()),
    orderId: text('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    eventType: text('event_type').notNull(), // created, status_changed, payment_proof, payment_verified, cancelled
    fromStatus: text('from_status'),
    toStatus: text('to_status'),
    note: text('note'),
    actorId: text('actor_id').references(() => users.id),
    createdAt: integer('created_at', { mode: 'timestamp' })
      .notNull()
      .$default(() => new Date()),
  },
  (t) => [index('order_events_order_id_idx').on(t.orderId)],
);

export type OrderEvent = typeof orderEvents.$inferSelect;
