/**
 * Tiny per-isolate cache for public, non-personal reads (D1 bills rows scanned per query).
 * Each Worker isolate keeps its own copy, so data can be up to `ttlMs` stale; use only where that is fine.
 * Concurrent misses share one in-flight promise; a failed load is not cached.
 */
const store = new Map<string, { at: number; value: Promise<unknown> }>();

export function cached<T>(key: string, ttlMs: number, load: () => Promise<T>): Promise<T> {
  const hit = store.get(key);
  if (hit && Date.now() - hit.at < ttlMs) return hit.value as Promise<T>;
  const value = load();
  store.set(key, { at: Date.now(), value });
  value.catch(() => {
    if (store.get(key)?.value === value) store.delete(key);
  });
  return value;
}

export function invalidateCached(prefix: string) {
  for (const k of store.keys()) if (k.startsWith(prefix)) store.delete(k);
}
