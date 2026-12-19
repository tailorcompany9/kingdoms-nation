// Small in-process limiter. It protects the single free-tier instance from
// brute force and accidental loops; per-account lockout lives in the database.
const buckets = new Map();

export function rateLimit({ windowMs = 60_000, max = 60, key = (req) => req.ip } = {}) {
  return (req, res, next) => {
    const now = Date.now();
    const id = `${req.method}:${req.path}:${key(req)}`;
    const entry = buckets.get(id);
    if (!entry || now > entry.resetAt) {
      buckets.set(id, { count: 1, resetAt: now + windowMs });
      return next();
    }
    entry.count += 1;
    if (entry.count > max) {
      res.setHeader('Retry-After', Math.ceil((entry.resetAt - now) / 1000));
      return res.status(429).json({ error: { code: 'rate_limited' } });
    }
    return next();
  };
}

// Keep the map from growing without bound on a long-lived instance.
setInterval(() => {
  const now = Date.now();
  for (const [id, entry] of buckets) if (now > entry.resetAt) buckets.delete(id);
}, 60_000).unref();
