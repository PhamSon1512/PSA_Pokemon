import { createRoute, z } from '@hono/zod-openapi';

export const OrderStatusEnum = z.enum(['PENDING', 'CONFIRMED', 'PACKING', 'SHIPPED', 'DELIVERED', 'CANCELLED', 'RETURNED']);

export const PaymentStatusEnum = z.enum(['UNPAID', 'AWAITING_VERIFY', 'PAID', 'FAILED', 'REFUNDED']);

export const OrderItemSchema = z.object({
  id: z.string(),
  orderId: z.string(),
  productId: z.string().nullable(),
  variantId: z.string().nullable(),
  variantLabel: z.string().nullable(),
  productName: z.string(),
  price: z.number(),
  snapshotPrice: z.number(),
  quantity: z.number(),
});

export const OrderSchema = z.object({
  id: z.string(),
  orderNumber: z.string(),
  userId: z.string().nullable(),
  customerName: z.string(),
  customerEmail: z.string().nullable(),
  customerPhone: z.string().nullable(),
  address: z.string().nullable(),
  shippingProvince: z.string().nullable(),
  shippingDistrict: z.string().nullable(),
  shippingWard: z.string().nullable(),
  note: z.string().nullable(),
  subtotal: z.number(),
  discount: z.number().nullable(),
  shipping: z.number().nullable(),
  total: z.number(),
  status: OrderStatusEnum,
  paymentMethod: z.string().nullable(),
  paymentStatus: PaymentStatusEnum,
  paymentProofUrl: z.string().nullable(),
  trackingCode: z.string().nullable(),
  paidAt: z.string().or(z.date()).nullable(),
  createdAt: z.string().or(z.date()),
});

export const OrderWithItemsSchema = OrderSchema.extend({
  items: z.array(OrderItemSchema),
  events: z.array(z.any()).optional(),
});

export const CreateOrderInput = z.object({
  items: z
    .array(
      z.object({
        productId: z.string(),
        variantId: z.string().optional(),
        quantity: z.number().int().positive(),
      }),
    )
    .min(1)
    .max(20),
  paymentMethod: z.enum(['cod', 'bank_transfer']),
  shipping: z.object({
    name: z.string().min(2),
    phone: z.string().regex(/^(0|\+84)\d{8,10}$/, 'Số điện thoại không hợp lệ'),
    email: z.string().email().optional().or(z.literal('')),
    address: z.string().min(5),
    province: z.string().optional(),
    district: z.string().optional(),
    ward: z.string().optional(),
  }),
  note: z.string().max(500).optional(),
});

export const createOrderRoute = createRoute({
  method: 'post',
  path: '/orders',
  tags: ['Orders'],
  request: {
    body: { content: { 'application/json': { schema: CreateOrderInput } } },
  },
  responses: {
    201: { content: { 'application/json': { schema: OrderWithItemsSchema } }, description: 'Created order' },
  },
});

export const listMyOrdersRoute = createRoute({
  method: 'get',
  path: '/orders',
  tags: ['Orders'],
  responses: {
    200: { content: { 'application/json': { schema: z.array(OrderSchema) } }, description: 'My orders' },
  },
});

export const getOrderDetailRoute = createRoute({
  method: 'get',
  path: '/orders/{id}',
  tags: ['Orders'],
  request: { params: z.object({ id: z.string() }) },
  responses: {
    200: { content: { 'application/json': { schema: OrderWithItemsSchema } }, description: 'Order detail' },
  },
});

export const cancelMyOrderRoute = createRoute({
  method: 'post',
  path: '/orders/{id}/cancel',
  tags: ['Orders'],
  request: {
    params: z.object({ id: z.string() }),
    body: {
      content: {
        'application/json': { schema: z.object({ reason: z.string().max(300).optional() }) },
      },
    },
  },
  responses: {
    200: { content: { 'application/json': { schema: OrderWithItemsSchema } }, description: 'Cancelled order' },
  },
});

export const submitPaymentProofRoute = createRoute({
  method: 'post',
  path: '/orders/{id}/payment-proof',
  tags: ['Orders'],
  request: {
    params: z.object({ id: z.string() }),
    body: {
      content: {
        'application/json': { schema: z.object({ proofUrl: z.string().url().optional() }) },
      },
    },
  },
  responses: {
    200: { content: { 'application/json': { schema: OrderWithItemsSchema } }, description: 'Updated payment proof' },
  },
});

export const adminListOrdersRoute = createRoute({
  method: 'get',
  path: '/admin/orders',
  tags: ['Admin Orders'],
  request: {
    query: z.object({
      status: z.string().optional(),
      paymentStatus: z.string().optional(),
      search: z.string().optional(),
      limit: z.coerce.number().optional(),
      cursor: z.string().optional(),
    }),
  },
  responses: {
    200: { content: { 'application/json': { schema: z.any() } }, description: 'Admin order list' },
  },
});

export const adminGetOrderRoute = createRoute({
  method: 'get',
  path: '/admin/orders/{id}',
  tags: ['Admin Orders'],
  request: { params: z.object({ id: z.string() }) },
  responses: {
    200: { content: { 'application/json': { schema: OrderWithItemsSchema } }, description: 'Admin order detail' },
  },
});

export const adminUpdateOrderStatusRoute = createRoute({
  method: 'patch',
  path: '/admin/orders/{id}/status',
  tags: ['Admin Orders'],
  request: {
    params: z.object({ id: z.string() }),
    body: {
      content: {
        'application/json': {
          schema: z.object({
            status: OrderStatusEnum,
            note: z.string().max(500).optional(),
            trackingCode: z.string().max(100).optional(),
          }),
        },
      },
    },
  },
  responses: {
    200: { content: { 'application/json': { schema: OrderWithItemsSchema } }, description: 'Updated order status' },
  },
});

export const adminVerifyPaymentRoute = createRoute({
  method: 'post',
  path: '/admin/orders/{id}/payment-verify',
  tags: ['Admin Orders'],
  request: {
    params: z.object({ id: z.string() }),
    body: {
      content: {
        'application/json': {
          schema: z.object({
            approved: z.boolean(),
            note: z.string().max(500).optional(),
          }),
        },
      },
    },
  },
  responses: {
    200: { content: { 'application/json': { schema: OrderWithItemsSchema } }, description: 'Verified payment' },
  },
});
