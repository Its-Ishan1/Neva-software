// Best-effort in-memory limiter (per server instance). Supabase Auth also enforces its own server-side rate limits;
// for multi-instance production put a shared limiter (e.g. Upstash/Redis or your edge/WAF) in front of /login.
const hits = new Map<string, { n: number; reset: number }>();
export function limited(key: string, max = 8, windowMs = 60_000): boolean {
  const now = Date.now(); const h = hits.get(key);
  if (!h || h.reset < now) { hits.set(key, { n: 1, reset: now + windowMs }); if (hits.size > 5000) hits.clear(); return false; }
  h.n += 1; return h.n > max;
}
