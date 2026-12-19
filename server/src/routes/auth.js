import { Router } from 'express';
import { config } from '../config.js';
import { asyncHandler, unauthorized } from '../lib/errors.js';
import { rateLimit } from '../middleware/rate-limit.js';
import { requireAuth, setSessionCookie, clearSessionCookie } from '../middleware/session.js';
import { createSession, login, logout, register } from '../services/auth.js';
import {
  bumpAttempts,
  confirmEnrollment,
  consumeChallenge,
  createChallenge,
  findChallenge,
  mfaState,
  startEnrollment,
  verifySecondFactor,
} from '../services/mfa.js';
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
    const { user } = await login({
      identifier,
      password,
      ip: req.ip,
      userAgent: req.headers['user-agent'],
      skipSession: true,
    });

    const state = await mfaState(user.id);
    if (state.required) {
      const kind = state.enrolled ? 'verify' : 'enroll';
      const { challenge } = await createChallenge(user.id, kind);
      return res.json({ mfa: kind === 'verify' ? 'code_required' : 'enroll_required', challenge });
    }

    const session = await createSession(user.id, { ip: req.ip, userAgent: req.headers['user-agent'] });
    setSessionCookie(res, session.token, cookieMaxAge);
    return res.json(await identityPayload(user.id));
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

// --- second factor -----------------------------------------------------------

async function finishLogin(res, userId) {
  const session = await createSession(userId, { ip: null, userAgent: null });
  setSessionCookie(res, session.token, cookieMaxAge);
  res.json(await identityPayload(userId));
}

router.post(
  '/mfa/enroll',
  rateLimit({ windowMs: 10 * 60_000, max: 20 }),
  asyncHandler(async (req, res) => {
    const row = await findChallenge(req.body?.challenge);
    if (row.kind !== 'enroll') throw unauthorized('mfa_challenge_invalid');
    const enrollment = await startEnrollment(row.user_id, row.email || row.username);
    res.json(enrollment);
  }),
);

router.post(
  '/mfa/enroll/confirm',
  rateLimit({ windowMs: 10 * 60_000, max: 30 }),
  asyncHandler(async (req, res) => {
    const row = await findChallenge(req.body?.challenge);
    if (row.kind !== 'enroll') throw unauthorized('mfa_challenge_invalid');
    const result = await confirmEnrollment(row.user_id, req.body?.code, req.ip);
    if (!result.ok) {
      await bumpAttempts(row.id);
      throw unauthorized('mfa_code_invalid');
    }
    await consumeChallenge(row.id);
    const session = await createSession(row.user_id, { ip: req.ip, userAgent: req.headers['user-agent'] });
    setSessionCookie(res, session.token, cookieMaxAge);
    const payload = await identityPayload(row.user_id);
    res.json({ ...payload, recoveryCodes: result.recoveryCodes });
  }),
);

router.post(
  '/mfa/verify',
  rateLimit({ windowMs: 10 * 60_000, max: 40 }),
  asyncHandler(async (req, res) => {
    const row = await findChallenge(req.body?.challenge);
    if (row.kind !== 'verify') throw unauthorized('mfa_challenge_invalid');
    const result = await verifySecondFactor(row.user_id, req.body?.code, req.ip);
    if (!result.ok) {
      await bumpAttempts(row.id);
      throw unauthorized(result.reason === 'code_reused' ? 'mfa_code_reused' : 'mfa_code_invalid');
    }
    await consumeChallenge(row.id);
    await finishLogin(res, row.user_id);
  }),
);

export default router;
