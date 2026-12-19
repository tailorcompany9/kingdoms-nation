import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from './config.js';
import { attachSession, sameOriginOnly } from './middleware/session.js';
import { rateLimit } from './middleware/rate-limit.js';
import authRoutes from './routes/auth.js';
import profileRoutes from './routes/profile.js';
import metaRoutes from './routes/meta.js';
import royalRoutes from './routes/royal.js';
import govRoutes from './routes/gov.js';
import worldRoutes from './routes/world.js';
import { health } from './db/pool.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.resolve(here, '../../public');

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'same-origin');
    res.setHeader('Permissions-Policy', 'geolocation=(), microphone=(), camera=()');
    res.setHeader(
      'Content-Security-Policy',
      [
        "default-src 'self'",
        "img-src 'self' data:",
        "style-src 'self' 'unsafe-inline'",
        "script-src 'self'",
        "connect-src 'self'",
        "font-src 'self'",
        "base-uri 'self'",
        "form-action 'self'",
        "frame-ancestors 'none'",
      ].join('; '),
    );
    if (config.isProd) res.setHeader('Strict-Transport-Security', 'max-age=15552000; includeSubDomains');
    next();
  });

  app.use(express.json({ limit: '64kb' }));
  app.use(sameOriginOnly);
  app.use(attachSession);

  app.get('/api/health', async (_req, res) => {
    const db = await health();
    res.status(db.ok ? 200 : 503).json({
      ok: db.ok,
      db,
      version: config.version,
      env: config.env,
      time: new Date().toISOString(),
    });
  });

  app.use('/api/auth', rateLimit({ windowMs: 60_000, max: 120 }), authRoutes);
  app.use('/api/profile', profileRoutes);
  app.use('/api/meta', rateLimit({ windowMs: 60_000, max: 120 }), metaRoutes);
  app.use('/api/royal', royalRoutes);
  app.use('/api/gov', govRoutes);
  app.use('/api/world', worldRoutes);

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: { code: 'not_found' } });
  });

  app.use(express.static(publicDir, { index: false, maxAge: '1h' }));

  // Single-page app fallback for every non-API route.
  app.get(/^\/(?!api\/).*/, (_req, res, next) => {
    res.sendFile(path.join(publicDir, 'index.html'), (err) => {
      if (err) next(err);
    });
  });

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, _next) => {
    if (err && err.status && err.status < 500) {
      return res.status(err.status).json({ error: { code: err.code, details: err.details } });
    }
    console.error('[http] unhandled error', err && err.stack ? err.stack : err);
    return res.status(500).json({ error: { code: 'internal_error' } });
  });

  return app;
}
