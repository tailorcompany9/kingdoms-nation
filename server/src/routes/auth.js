import { Router } from 'express';
import { config } from '../config.js';
import { asyncHandler, unauthorized } from '../lib/errors.js';
import { rateLimit } from '../middleware/rate-limit.js';
import { requireAuth, setSessionCookie, clearSessionCookie } from '../middleware/session.js';
import { createSession, login, logout, register } from '../services/auth.js';
import { getProfile } from '../services/profile.js';
import { pool } from '../db/pool.js';

const router = Router();

const cookieMaxAge = config.sessionTtlDays * 24 * 60 * 60;

async function identityPayload(userId) {
  const profile = await getProfile(userId);
  const { rows } = await pool.query(
    `SELECT ur.role_code, r.name_ar, r.name_en, r.rank
       FROM user_roles ur JOIN roles r ON r.code = ur.role_code
      WHERE ur.user_id = $1 ORDER BY r.rank DESC`,
    [userId],
  );
  const { rows: perms } = await pool.query(
    `SELECT DISTINCT permission_code FROM role_permissions
      WHERE role_code = ANY($1::text[])`,
    [rows.map((r) => r.role_code)],
  );
  return {
    profile,
    roles: rows.map((r) => ({ code: r.role_code, nameAr: r.name_ar, nameEn: r.name_en, rank: r.rank })),
    permissions: perms.map((p) => p.permission_code),
  };
}

router.post(
  '/register',
  rateLimit({ windowMs: 10 * 60_000, max: 20 }),
  asyncHandler(async (req, res) => {
    const { username, email, password, displayName, cityCode, locale } = req.body || {};
    const { user } = await register({
      username,
      email,
      password,
      displayName,
      cityCode,
      locale,
      ip: req.ip,
    });
    const session = await createSession(user.id, { ip: req.ip, userAgent: req.headers['user-agent'] });
    setSessionCookie(res, session.token, cookieMaxAge);
    res.status(201).json(await identityPayload(user.id));
  }),
);

router.post(
  '/login',
  rateLimit({ windowMs: 10 * 60_000, max: 30 }),
  asyncHandler(async (req, res) => {
    const { identifier, password } = req.body || {};
    const { user, session } = await login({
      identifier,
      password,
      ip: req.ip,
      userAgent: req.headers['user-agent'],
    });
    setSessionCookie(res, session.token, cookieMaxAge);
    res.json(await identityPayload(user.id));
  }),
);

router.post(
  '/logout',
  asyncHandler(async (req, res) => {
    if (req.user) await logout(req.user.sessionId, req.user.id, req.ip);
    clearSessionCookie(res);
    res.json({ ok: true });
  }),
);

router.get(
  '/me',
  requireAuth,
  asyncHandler(async (req, res) => {
    res.json(await identityPayload(req.user.id));
  }),
);

export default router;
