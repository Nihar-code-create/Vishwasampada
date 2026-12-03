import { useEffect, useRef, useState, useCallback } from 'react';

// Tiny in-memory response cache shared across every useApiData() call in
// the tab's lifetime. Switching Books -> Gallery -> Books back again (or
// two components mounting the same query) reuses the last response
// instead of refetching, until `ttlMs` elapses — the module-level Map
// outlives any single component's mount/unmount.
const cache = new Map();

export function invalidateApiCache(key) {
  if (key) cache.delete(key);
  else cache.clear();
}

// `key` identifies the cached entry (pass null to skip fetching, e.g.
// while waiting on an auth session). `fetcher` is called with no args and
// must return a promise. Returns stale cached data immediately (if any)
// while a background refresh runs, so a cache hit never shows a skeleton.
export function useApiData(key, fetcher, { ttlMs = 60_000 } = {}) {
  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;

  const cached = key ? cache.get(key) : null;
  const [data, setData] = useState(cached?.data ?? null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(!cached && !!key);

  const run = useCallback(
    async (force) => {
      if (!key) return;
      const entry = cache.get(key);
      const isFresh = entry && Date.now() - entry.at < ttlMs;
      if (isFresh && !force) {
        setData(entry.data);
        setLoading(false);
        return;
      }
      if (!entry) setLoading(true);
      try {
        const result = await fetcherRef.current();
        cache.set(key, { data: result, at: Date.now() });
        setData(result);
        setError(null);
      } catch (err) {
        setError(err);
      } finally {
        setLoading(false);
      }
    },
    [key, ttlMs]
  );

  useEffect(() => {
    run(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const refresh = useCallback(() => run(true), [run]);

  return { data, loading, error, refresh };
}

// Delays updating the returned value until `value` has stopped changing
// for `delayMs` — used on search/filter inputs so every keystroke doesn't
// trigger its own filter pass or request.
export function useDebouncedValue(value, delayMs = 300) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(id);
  }, [value, delayMs]);
  return debounced;
}
