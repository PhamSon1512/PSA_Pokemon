import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/d1';
import { describe, expect, it } from 'vitest';
import { batchGuard } from '../batch-guard';

/** Minimal D1 stand-in recording what drizzle's batch() sends. */
function fakeD1() {
  const sent: { sql: string; params: unknown[] }[] = [];
  const prepare = (q: string) => ({
    bind: (...params: unknown[]) => {
      const stmt = { sql: q, params };
      return stmt;
    },
  });
  return {
    sent,
    client: {
      prepare,
      batch: async (stmts: { sql: string; params: unknown[] }[]) => {
        sent.push(...stmts);
        return stmts.map(() => ({ results: [], success: true, meta: {} }));
      },
    },
  };
}

describe('batchGuard inside db.batch', () => {
  it('binds its parameters instead of crashing the batch', async () => {
    const { client, sent } = fakeD1();
    const db = drizzle(client as any);
    await db.batch([
      batchGuard(db, 'DELIVERY_CHANGED', sql`SELECT 1 FROM delivery_requests WHERE id = ${'req_1'} AND status = ${'PENDING'}`),
      db.run(sql`SELECT 1`),
    ] as any);
    expect(sent[0].sql).toContain('INSERT INTO batch_guards');
    expect(sent[0].params).toEqual(['DELIVERY_CHANGED', 'req_1', 'PENDING']);
  });
});
