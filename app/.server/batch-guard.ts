import type { SQL } from 'drizzle-orm';
import type { DrizzleD1Database } from 'drizzle-orm/d1';
import { sql } from 'drizzle-orm';

/**
 * First statement of a db.batch: aborts the whole batch with `code` unless `expected`
 * (a `SELECT 1 FROM ... WHERE ...`) still finds the row in the state the service read.
 * Backed by the `batch_guards` table + trigger (migration 20261210180000).
 */
export function batchGuard(db: DrizzleD1Database<any>, code: string, expected: SQL) {
  const raw = db.run(sql`INSERT INTO batch_guards (code) SELECT ${code} WHERE NOT EXISTS (${expected})`) as any;
  // drizzle's D1 batch() binds parameters on `_prepare().stmt`, but a db.run() query has no stmt
  // ("Cannot read properties of undefined (reading 'bind')"): every guard with a parameter crashed
  // the whole batch. Hand batch() a prepared D1 statement instead.
  const query = raw.getQuery();
  const client = (db as any).$client;
  raw._prepare = () => ({
    getQuery: () => query,
    stmt: client.prepare(query.sql),
    mapResult: (result: unknown) => result,
  });
  return raw;
}

/** True if a D1 error came from batchGuard with this code. */
export function isGuardError(err: unknown, code: string) {
  const msg = String((err as any)?.message ?? err ?? '') + String((err as any)?.cause?.message ?? '');
  return msg.includes(code);
}
