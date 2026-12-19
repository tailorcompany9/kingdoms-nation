import { Router } from 'express';
import { asyncHandler } from '../lib/errors.js';
import { requireAuth } from '../middleware/session.js';
import { rateLimit } from '../middleware/rate-limit.js';
import { getProfile, myAuditTrail, updateProfile } from '../services/profile.js';
import { changePassword } from '../services/auth.js';

const router = Router();

router.get(
  '/',
  requireAuth,
  asyncHandler(async (req, res) => {
    res.json(await getProfile(req.user.id));
  }),
);

router.patch(
  '/',
  requireAuth,
  rateLimit({ windowMs: 60_000, max: 20 }),
  asyncHandler(async (req, res) => {
    const { displayName, bio, cityCode, locale } = req.body || {};
    const profile = await updateProfile({
      userId: req.user.id,
      displayName,
      bio,
      cityCode,
      locale,
      ip: req.ip,
    });
    res.json(profile);
  }),
);

router.post(
  '/password',
  requireAuth,
  rateLimit({ windowMs: 10 * 60_000, max: 10 }),
  asyncHandler(async (req, res) => {
    const { currentPassword, newPassword } = req.body || {};
    await changePassword({
      userId: req.user.id,
      currentPassword,
      newPassword,
      keepSessionId: req.user.sessionId,
      ip: req.ip,
    });
    res.json({ ok: true });
  }),
);

router.get(
  '/audit',
  requireAuth,
  asyncHandler(async (req, res) => {
    res.json({ entries: await myAuditTrail(req.user.id, req.query.limit) });
  }),
);

export default router;
