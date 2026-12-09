import { createId } from '@paralleldrive/cuid2';
import { index, integer, sqliteTable as table, text } from 'drizzle-orm/sqlite-core';
import { products } from './product';
import { users } from './user';

export const orders = table(
  'orders',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => createId()),
    orderNumber: text('order_number').notNull().unique(),
    userId: text('user_id').references(() => users.id),
    customerName: text('customer_name').notNull(),
    customerEmail: text('customer_email'),
    customerPhone: text('customer_phone'),
    address: text('address'),
    shippingProvince: text('shipping_province'),
    shippingDistrict: text('shipping_district'),
    shippingWard: text('shipping_ward'),
    note: text('note'),
    subtotal: integer('subtotal').notNull(),
    discount: integer('discount').default(0),
    shipping: integer('shipping').default(0),
    total: integer('total').notNull(),
    status: text('status', {
      enum: ['PENDING', 'CONFIRMED', 'PACKING', 'SHIPPED', 'DELIVERED', 'CANCELLED', 'RETURNED'],
    })
      .notNull()
      .default('PENDING'),
    paymentMethod: text('payment_method').default('cod'),
    paymentStatus: text('payment_status', {
      enum: ['UNPAID', 'AWAITING_VERIFY', 'PAID', 'FAILED', 'REFUNDED'],
    })
      .notNull()
      .default('UNPAID'),
    paymentProofUrl: text('payment_proof_url'),
    paymentVerifiedAt: integer('payment_verified_at', { mode: 'timestamp' }),
    paymentVerifiedBy: text('payment_verified_by').references(() => users.id),
    trackingCode: text('tracking_code'),
    cancelledReason: text('cancelled_reason'),
    cancelledAt: integer('cancelled_at', { mode: 'timestamp' }),
    cancelledBy: text('cancelled_by').references(() => users.id),
    paidAt: integer('paid_at', { mode: 'timestamp' }),
    createdAt: integer('created_at', { mode: 'timestamp' })
      .notNull()
      .$default(() => new Date()),
  },
  (t) => [
    index('orders_user_id_idx').on(t.userId),
    index('orders_status_idx').on(t.status),
    index('orders_payment_status_idx').on(t.paymentStatus),
    index('orders_created_at_idx').on(t.createdAt),
  ],
);

export const orderItems = table('order_items', {
  id: text('id')
    .primaryKey()
    .$defaultFn(() => createId()),
  orderId: text('order_id')
    .notNull()
    .references(() => orders.id, { onDelete: 'cascade' }),
  productId: text('product_id').references(() => products.id),
  variantId: text('variant_id'),
  variantLabel: text('variant_label'),
  productName: text('product_name').notNull(),
  price: integer('price').notNull(),
  snapshotPrice: integer('snapshot_price').notNull().default(0),
  quantity: integer('quantity').notNull(),
});
