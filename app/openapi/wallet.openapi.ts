import { createRoute, z } from '@hono/zod-openapi';

const AnyJson = { 'application/json': { schema: z.any() } };
const ok = (description: string) => ({ 200: { description, content: AnyJson } });
const IdParam = z.object({ id: z.string().min(1).max(64) });
const Paging = {
  limit: z.coerce.number().int().min(1).max(100).optional(),
  offset: z.coerce.number().int().min(0).optional(),
};

// ─── Customer ─────────────────────────────────────────────────────────────────

export const getMyWalletRoute = createRoute({
  method: 'get',
  path: '/wallet',
  tags: ['Wallet'],
  summary: 'Current wallet balance + top-up limits',
  responses: ok('Wallet summary'),
});

export const listMyWalletTransactionsRoute = createRoute({
  method: 'get',
  path: '/wallet/transactions',
  tags: ['Wallet'],
  request: { query: z.object({ ...Paging, type: z.string().max(30).optional() }) },
  responses: ok('Wallet ledger'),
});

export const listMyTopupsRoute = createRoute({
  method: 'get',
  path: '/wallet/topups',
  tags: ['Wallet'],
  request: { query: z.object(Paging) },
  responses: ok('My top-up requests'),
});

export const createTopupRoute = createRoute({
  method: 'post',
  path: '/wallet/topups',
  tags: ['Wallet'],
  summary: 'Create a top-up request; returns bank info + fixed transfer content',
  request: {
    body: {
      content: {
        'application/json': {
          schema: z.object({
            amount: z.number().int().positive(),
            customerNote: z.string().max(300).nullable().optional(),
          }),
        },
      },
    },
  },
  responses: { 201: { description: 'Created top-up', content: AnyJson } },
});

export const getMyTopupRoute = createRoute({
  method: 'get',
  path: '/wallet/topups/{id}',
  tags: ['Wallet'],
  request: { params: IdParam },
  responses: ok('Top-up detail'),
});

export const confirmTopupRoute = createRoute({
  method: 'post',
  path: '/wallet/topups/{id}/confirm',
  tags: ['Wallet'],
  summary: 'Customer confirms the bank transfer was made',
  request: {
    params: IdParam,
    body: {
      content: {
        'application/json': { schema: z.object({ proofUrl: z.string().url().max(1000).nullable().optional() }) },
      },
    },
  },
  responses: ok('Top-up awaiting verification'),
});

export const cancelTopupRoute = createRoute({
  method: 'post',
  path: '/wallet/topups/{id}/cancel',
  tags: ['Wallet'],
  request: { params: IdParam },
  responses: ok('Cancelled'),
});

export const payOrderWithWalletRoute = createRoute({
  method: 'post',
  path: '/wallet/pay/order/{id}',
  tags: ['Wallet'],
  summary: 'Pay a shop order with wallet balance',
  request: { params: IdParam },
  responses: ok('Paid'),
});

export const payGradingWithWalletRoute = createRoute({
  method: 'post',
  path: '/wallet/pay/grading/{id}',
  tags: ['Wallet'],
  summary: 'Pay a grading service fee with wallet balance',
  request: { params: IdParam },
  responses: ok('Paid'),
});

// ─── Admin ────────────────────────────────────────────────────────────────────

export const adminListTopupsRoute = createRoute({
  method: 'get',
  path: '/admin/wallet-topups',
  tags: ['Admin Wallet'],
  request: {
    query: z.object({ ...Paging, status: z.string().max(30).optional(), search: z.string().max(100).optional() }),
  },
  responses: ok('Top-up queue'),
});

export const adminApproveTopupRoute = createRoute({
  method: 'post',
  path: '/admin/wallet-topups/{id}/approve',
  tags: ['Admin Wallet'],
  summary: 'Mark money received → credit wallet atomically',
  request: {
    params: IdParam,
    body: {
      content: {
        'application/json': {
          schema: z.object({
            receivedAmount: z.number().int().positive().nullable().optional(),
            note: z.string().max(300).nullable().optional(),
          }),
        },
      },
    },
  },
  responses: ok('Approved'),
});

export const adminRejectTopupRoute = createRoute({
  method: 'post',
  path: '/admin/wallet-topups/{id}/reject',
  tags: ['Admin Wallet'],
  request: {
    params: IdParam,
    body: { content: { 'application/json': { schema: z.object({ reason: z.string().min(3).max(300) }) } } },
  },
  responses: ok('Rejected'),
});
