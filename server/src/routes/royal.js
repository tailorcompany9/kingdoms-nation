import { Router } from 'express';
import { pool } from '../db/pool.js';
import { asyncHandler } from '../lib/errors.js';
import { requireAuth, requirePermission } from '../middleware/session.js';
import { claimThrone } from '../services/mfa.js';
import { rateLimit } from '../middleware/rate-limit.js';

const router = Router();

/**
 * The royal dashboard. Every number comes from the database and the access
 * check happens here on the server — hiding the button in the UI proves nothing.
 */
router.get(
  '/summary',
  requireAuth,
  requirePermission('royal.view'),
  asyncHandler(async (_req, res) => {
    const [treasury, counts, ministries, recent] = await Promise.all([
      pool.query(
        `SELECT b.account_no, b.balance, b.currency_code
           FROM nation_state n
           JOIN bank_accounts b ON b.id = n.treasury_account_id
          WHERE n.id = 1`,
      ),
      pool.query(
        `SELECT
           (SELECT count(*)::int FROM users WHERE status = 'active') AS citizens,
           (SELECT count(*)::int FROM land_parcels) AS land_parcels,
           (SELECT count(*)::int FROM properties WHERE deleted_at IS NULL) AS properties,
           (SELECT count(*)::int FROM companies WHERE status <> 'closed') AS companies,
           (SELECT count(*)::int FROM employments WHERE status = 'active') AS employments`,
      ),
      pool.query(`SELECT code, name_ar, name_en, budget, status FROM ministries ORDER BY code`),
      pool.query(
        `SELECT a.action, a.created_at, u.username
           FROM audit_log a LEFT JOIN users u ON u.id = a.actor_user_id
          ORDER BY a.id DESC LIMIT 20`,
      ),
    ]);

    res.json({
      treasury: treasury.rows[0]
        ? {
            accountNo: treasury.rows[0].account_no,
            balance: Number(treasury.rows[0].balance),
            currency: treasury.rows[0].currency_code,
          }
        : null,
      counts: counts.rows[0],
      ministries: ministries.rows.map((m) => ({
        code: m.code,
        nameAr: m.name_ar,
        nameEn: m.name_en,
        budget: Number(m.budget),
        status: m.status,
      })),
      recentAudit: recent.rows,
    });
  }),
);

// One-time activation of the royal account: the configured email plus the
// one-time claim code the owner received privately.
router.post(
  '/claim',
  requireAuth,
  rateLimit({ windowMs: 10 * 60_000, max: 10 }),
  asyncHandler(async (req, res) => {
    await claimThrone({
      userId: req.user.id,
      email: req.user.email,
      claimCode: req.body?.claimCode,
      ip: req.ip,
    });
    res.json({ ok: true });
  }),
);

export default router;
