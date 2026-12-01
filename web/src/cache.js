// Caching for busy reads, so page views don't re-read thousands of D1 rows each time.
// The free D1 plan allows 5 million rows read a day across the whole Cloudflare account
// (Basecamp shares it), and a single uncached board build reads every price from the last day.
//
// Two layers:
//   1. This Worker instance's memory. Free and instant, but each instance has its own copy
//      and it's gone when the instance shuts down.
//   2. Cloudflare's edge cache (caches.default). Shared by every visitor to the same data center,
//      no limits. Only works on seatdip.com; on the workers.dev address it quietly does nothing.
// The fare board itself also goes in KV (CACHE_KV) so every data center shares one copy; see board.js.

const MEM = new Map();
const MEM_MAX = 300;

function memGet(key) {
  const hit = MEM.get(key);
  if (!hit) return undefined;
  if (hit.exp < Date.now()) { MEM.delete(key); return undefined; }
  return hit.value;
}

function memSet(key, value, ttlSec) {
  if (MEM.size >= MEM_MAX) MEM.delete(MEM.keys().next().value); // drop the oldest
  MEM.set(key, { value, exp: Date.now() + ttlSec * 1000 });
}

const edgeKey = (key) => new Request(`https://seatdip.com/__cache/${encodeURIComponent(key)}`);

/**
 * cached(key, ttlSec, fn): fn's result for up to ttlSec seconds. fn must return something JSON-safe.
 * Errors from fn are not cached. Cache trouble never breaks the page; it just falls through to fn.
 */
export async function cached(key, ttlSec, fn) {
  const m = memGet(key);
  if (m !== undefined) return m;
  const edge = typeof caches !== "undefined" ? caches.default : null;
  if (edge) {
    try {
      const res = await edge.match(edgeKey(key));
      if (res) {
        const value = await res.json();
        memSet(key, value, Math.min(ttlSec, 60));
        return value;
      }
    } catch {}
  }
  const value = await fn();
  memSet(key, value, ttlSec);
  if (edge) {
    try {
      await edge.put(edgeKey(key), new Response(JSON.stringify(value), {
        headers: { "Content-Type": "application/json", "Cache-Control": `public, max-age=${ttlSec}` },
      }));
    } catch {}
  }
  return value;
}

// A prepared D1 statement's rows, cached. Keys should include every bound value.
export async function cachedAll(key, ttlSec, stmt) {
  return { results: await cached(key, ttlSec, async () => (await stmt.all()).results) };
}

// Today in UTC, for cache keys of queries that use date('now').
export const utcDay = () => new Date().toISOString().slice(0, 10);
