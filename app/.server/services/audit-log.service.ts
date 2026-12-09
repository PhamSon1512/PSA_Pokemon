import type { ListOptions } from './_pagination';
import type { DrizzleD1Database } from 'drizzle-orm/d1';
import { createId } from '@paralleldrive/cuid2';
import { and, desc, eq, like, or } from 'drizzle-orm';
import { auditLogs } from '~/models';
import { clampLimit, cursorCondition, toPage } from './_pagination';

export interface RecordAuditLogInput {
  actorId?: string | null;
  actorEmail?: string | null;
  action: string;
  resource: string;
  resourceId?: string | null;
  summary: string;
  metadata?: Record<string, unknown> | null;
  ip?: string | null;
}

export async function recordAuditLog(db: DrizzleD1Database<any>, input: RecordAuditLogInput) {
  try {
    await db.insert(auditLogs).values({
      id: createId(),
      actorId: input.actorId ?? null,
      actorEmail: input.actorEmail ?? null,
      action: input.action,
      resource: input.resource,
      resourceId: input.resourceId ?? null,
      summary: input.summary,
      metadata: input.metadata ? JSON.stringify(input.metadata) : null,
      ip: input.ip ?? null,
      createdAt: new Date(),
    });
  } catch {
    // Non-blocking audit logging
  }
}

/** Writes many entries in one D1 round trip (bulk actions). Non-blocking like recordAuditLog. */
export async function recordAuditLogs(db: DrizzleD1Database<any>, inputs: RecordAuditLogInput[]) {
  if (!inputs.length) return;
  const now = new Date();
  const rows = inputs.map((input) => ({
    id: createId(),
    actorId: input.actorId ?? null,
    actorEmail: input.actorEmail ?? null,
    action: input.action,
    resource: input.resource,
    resourceId: input.resourceId ?? null,
    summary: input.summary,
    metadata: input.metadata ? JSON.stringify(input.metadata) : null,
    ip: input.ip ?? null,
    createdAt: now,
  }));
  // D1 allows 100 bound parameters per statement; 10 columns per row → at most 9 rows per INSERT.
  const chunks: (typeof rows)[] = [];
  for (let i = 0; i < rows.length; i += 9) chunks.push(rows.slice(i, i + 9));
  try {
    await db.batch(chunks.map((chunk) => db.insert(auditLogs).values(chunk)) as any);
  } catch {
    // Non-blocking audit logging
  }
}

export async function listAuditLogs(db: DrizzleD1Database<any>, opts: ListOptions & { resource?: string; search?: string } = {}) {
  const limit = clampLimit(opts.limit);
  const conditions: any[] = [];
  if (opts.resource && opts.resource !== 'all') {
    conditions.push(eq(auditLogs.resource, opts.resource));
  }
  if (opts.search?.trim()) {
    const pattern = `%${opts.search.trim()}%`;
    conditions.push(
      or(
        like(auditLogs.summary, pattern),
        like(auditLogs.action, pattern),
        like(auditLogs.actorEmail, pattern),
        like(auditLogs.resourceId, pattern),
      ),
    );
  }
  const cursor = cursorCondition(auditLogs.createdAt, auditLogs.id, opts.cursor);
  if (cursor) conditions.push(cursor);

  const rows = await db
    .select()
    .from(auditLogs)
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(auditLogs.createdAt), desc(auditLogs.id))
    .limit(limit + 1);

  return toPage(rows, limit);
}
