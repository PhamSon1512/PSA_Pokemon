import { createRoute, z } from '@hono/zod-openapi';

export const PaymentAccountSchema = z.object({
  id: z.string(),
  bankCode: z.string(),
  bankName: z.string(),
  accountNo: z.string(),
  accountName: z.string(),
  isDefault: z.boolean(),
  status: z.enum(['ACTIVE', 'INACTIVE']),
  qrImageUrl: z.string().nullable().optional(),
  note: z.string().nullable().optional(),
  createdAt: z.string().or(z.date()),
});

export const getDefaultPaymentAccountRoute = createRoute({
  method: 'get',
  path: '/payment-accounts/default',
  tags: ['Payment'],
  summary: 'Get default active bank account for VietQR',
  responses: {
    200: {
      description: 'Default payment account or null',
      content: { 'application/json': { schema: PaymentAccountSchema.nullable() } },
    },
  },
});

export const adminListPaymentAccountsRoute = createRoute({
  method: 'get',
  path: '/admin/payment-accounts',
  tags: ['Admin Payment'],
  responses: {
    200: {
      description: 'List payment accounts',
      content: { 'application/json': { schema: z.array(PaymentAccountSchema) } },
    },
  },
});

export const adminCreatePaymentAccountRoute = createRoute({
  method: 'post',
  path: '/admin/payment-accounts',
  tags: ['Admin Payment'],
  request: {
    body: {
      content: {
        'application/json': {
          schema: z.object({
            bankCode: z.string().min(2),
            bankName: z.string().min(2),
            accountNo: z.string().min(4),
            accountName: z.string().min(2),
            isDefault: z.boolean().optional().default(false),
            status: z.enum(['ACTIVE', 'INACTIVE']).optional().default('ACTIVE'),
            qrImageUrl: z.string().url().max(1000).nullable().optional(),
            note: z.string().max(500).nullable().optional(),
          }),
        },
      },
    },
  },
  responses: {
    201: {
      description: 'Created payment account',
      content: { 'application/json': { schema: PaymentAccountSchema } },
    },
  },
});

export const adminUpdatePaymentAccountRoute = createRoute({
  method: 'patch',
  path: '/admin/payment-accounts/{id}',
  tags: ['Admin Payment'],
  request: {
    params: z.object({ id: z.string() }),
    body: {
      content: {
        'application/json': {
          schema: z.object({
            bankCode: z.string().min(2).optional(),
            bankName: z.string().min(2).optional(),
            accountNo: z.string().min(4).optional(),
            accountName: z.string().min(2).optional(),
            isDefault: z.boolean().optional(),
            status: z.enum(['ACTIVE', 'INACTIVE']).optional(),
            qrImageUrl: z.string().url().max(1000).nullable().optional(),
            note: z.string().max(500).nullable().optional(),
          }),
        },
      },
    },
  },
  responses: {
    200: {
      description: 'Updated payment account',
      content: { 'application/json': { schema: PaymentAccountSchema } },
    },
  },
});

export const adminDeletePaymentAccountRoute = createRoute({
  method: 'delete',
  path: '/admin/payment-accounts/{id}',
  tags: ['Admin Payment'],
  request: { params: z.object({ id: z.string() }) },
  responses: {
    200: {
      description: 'Deleted',
      content: { 'application/json': { schema: z.object({ success: z.boolean() }) } },
    },
  },
});
