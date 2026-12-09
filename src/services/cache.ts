/**
 * Bounded in-memory TTL response cache used to eliminate redundant network and AI API calls.
 */
export interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

export class TimedResponseCache<T> {
  private readonly store = new Map<string, CacheEntry<T>>();
  private readonly defaultTtlMs: number;
  private readonly maxEntries: number;

  constructor(options?: { ttlMs?: number; maxEntries?: number }) {
    this.defaultTtlMs = options?.ttlMs ?? 5 * 60 * 1000;
    this.maxEntries = Math.max(1, options?.maxEntries ?? 64);
  }

  /**
   * Retrieves a non-expired cached value, pruning stale entries on access.
   */
  get(key: string, now = Date.now()): T | undefined {
    const entry = this.store.get(key);
    if (!entry) return undefined;
    if (entry.expiresAt <= now) {
      this.store.delete(key);
      return undefined;
    }
    // Refresh insertion order for LRU eviction behavior
    this.store.delete(key);
    this.store.set(key, entry);
    return entry.value;
  }

  /**
   * Stores a value with an optional per-entry TTL override.
   */
  set(key: string, value: T, ttlMs = this.defaultTtlMs, now = Date.now()): void {
    if (this.store.has(key)) {
      this.store.delete(key);
    } else if (this.store.size >= this.maxEntries) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey !== undefined) {
        this.store.delete(oldestKey);
      }
    }
    this.store.set(key, {
      value,
      expiresAt: now + Math.max(1, ttlMs),
    });
  }

  has(key: string, now = Date.now()): boolean {
    return this.get(key, now) !== undefined;
  }

  delete(key: string): boolean {
    return this.store.delete(key);
  }

  clear(): void {
    this.store.clear();
  }

  get size(): number {
    return this.store.size;
  }
}

/**
 * Generates a compact, deterministic cache key from structured request payloads.
 */
export function buildPayloadCacheKey(parts: ReadonlyArray<string | number | undefined | null>): string {
  const normalized = parts.map((p) => (p === undefined || p === null ? '' : String(p))).join('|');
  let hash = 2166136261;
  for (let i = 0; i < normalized.length; i++) {
    hash = Math.imul(hash ^ normalized.charCodeAt(i), 16777619) >>> 0;
  }
  return `k_${hash.toString(36)}_${normalized.length}`;
}
