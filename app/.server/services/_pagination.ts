import type { SQLiteColumn } from 'drizzle-orm/sqlite-core';
import { and, eq, lt, or } from 'drizzle-orm';

/** Hard cap for any admin list endpoint. */
export const MAX_PAGE_SIZE = 50;
export const DEFAULT_PAGE_SIZE = 20;

export function clampLimit(limit: number | undefined, fallback = DEFAULT_PAGE_SIZE): number {
  const n = Number.isFinite(limit) ? Math.floor(limit as number) : fallback;
  return Math.min(Math.max(n, 1), MAX_PAGE_SIZE);
}

export type ListOptions = { limit?: number; cursor?: string };

/** Cursor = `<createdAtMs>_<id>`, ordering is always (createdAt DESC, id DESC). */
export function encodeCursor(createdAt: Date, id: string): string {
  return `${createdAt.getTime()}_${id}`;
}

function decodeCursor(cursor?: string): { ts: Date; id: string } | null {
  if (!cursor) return null;
  const sep = cursor.indexOf('_');
  if (sep < 1) return null;
  const ms = Number(cursor.slice(0, sep));
  const id = cursor.slice(sep + 1);
  if (!Number.isFinite(ms) || !id) return null;
  return { ts: new Date(ms), id };
}

/** WHERE fragment selecting rows strictly after the cursor in (createdAt DESC, id DESC) order. */
export function cursorCondition(createdAtCol: SQLiteColumn, idCol: SQLiteColumn, cursor?: string) {
  const c = decodeCursor(cursor);
  if (!c) return undefined;
  return or(lt(createdAtCol, c.ts), and(eq(createdAtCol, c.ts), lt(idCol, c.id)));
}

/** Rows were fetched with limit + 1; trims the extra row and derives the next cursor. */
export function toPage<T extends { id: string; createdAt: Date }>(rows: T[], limit: number) {
  const hasMore = rows.length > limit;
  const items = hasMore ? rows.slice(0, limit) : rows;
  const last = items[items.length - 1];
  return { items, nextCursor: hasMore && last ? encodeCursor(last.createdAt, last.id) : null };
}
