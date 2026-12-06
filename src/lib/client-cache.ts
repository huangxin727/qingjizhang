// Lightweight in-memory Stale-While-Revalidate cache for instant tab switching

interface CacheEntry<T> {
  data: T;
  timestamp: number;
}

const cache = new Map<string, CacheEntry<unknown>>();
const inflight = new Map<string, Promise<unknown>>();

export function getCached<T>(url: string): T | null {
  const entry = cache.get(url);
  return entry ? (entry.data as T) : null;
}

export function setCached<T>(url: string, data: T): void {
  cache.set(url, { data, timestamp: Date.now() });
}

export async function fetchWithCache<T>(
  url: string,
  options?: { force?: boolean }
): Promise<T> {
  // Only deduplicate concurrent non-forced reads; forced fetches after mutations must never reuse a stale in-flight GET
  if (!options?.force && inflight.has(url)) {
    return inflight.get(url) as Promise<T>;
  }

  const promise = fetch(url, { cache: "no-store" })
    .then(async (res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = (await res.json()) as T;
      setCached(url, json);
      return json;
    })
    .finally(() => {
      if (inflight.get(url) === promise) {
        inflight.delete(url);
      }
    });

  inflight.set(url, promise);
  return promise;
}

export function prefetchUrls(urls: string[]): void {
  for (const url of urls) {
    if (!cache.has(url) && !inflight.has(url)) {
      fetchWithCache(url).catch(() => {});
    }
  }
}

export function invalidateAllCache(): void {
  cache.clear();
}
