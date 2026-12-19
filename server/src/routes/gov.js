import { Router } from 'express';
import { pool } from '../db/pool.js';
import { asyncHandler, forbidden, notFound } from '../lib/errors.js';
import { requireAuth, requirePermission } from '../middleware/session.js';

const router = Router();

/**
 * Ministry dashboards. Authority is scoped: a minister sees and manages the
 * ministry they were appointed to, and nothing else. The check reads the
 * assignment from the database on every request.
 */
router.get(
  '/ministries',
  requireAuth,
  requirePermission('ministry.view'),
  asyncHandler(async (req, res) => {
    const { rows } = await pool.query(
      `SELECT m.code, m.name_ar, m.name_en, m.budget, m.spent, m.status,
              (SELECT count(*)::int FROM employments e
                WHERE e.ministry_code = m.code AND e.status = 'active') AS staff,
              (SELECT count(*)::int FROM ministry_reports r WHERE r.ministry_code = m.code) AS reports
         FROM ministries m
        ORDER BY m.code`,
    );
    const scoped = req.user.roles.includes('king') ? null : req.user.ministries;
    res.json({
      ministries: rows.map((m) => ({
        code: m.code,
        nameAr: m.name_ar,
        nameEn: m.name_en,
        budget: Number(m.budget),
        spent: Number(m.spent),
        status: m.status,
        staff: m.staff,
        reports: m.reports,
        canManage: scoped === null || scoped.includes(m.code),
      })),
    });
  }),
);

router.get(
  '/ministry/:code',
  requireAuth,
  requirePermission('ministry.view'),
  asyncHandler(async (req, res) => {
    const code = String(req.params.code || '');
    const isKing = req.user.roles.includes('king');
    if (!isKing && !req.user.ministries.includes(code)) {
      throw forbidden('ministry_scope_denied');
    }

    const { rows } = await pool.query(
      `SELECT code, name_ar, name_en, budget, spent, status, minister_user_id FROM ministries WHERE code = $1`,
      [code],
    );
    if (rows.length === 0) throw notFound('ministry_not_found');
    const m = rows[0];

    const staff = await pool.query(
      `SELECT count(*)::int AS total,
              coalesce(sum(salary), 0) AS payroll
         FROM employments WHERE ministry_code = $1 AND status = 'active'`,
      [code],
    );
    const reports = await pool.query(
      `SELECT id, title_ar, title_en, created_at FROM ministry_reports
        WHERE ministry_code = $1 ORDER BY created_at DESC LIMIT 10`,
      [code],
    );

    res.json({
      ministry: {
        code: m.code,
        nameAr: m.name_ar,
        nameEn: m.name_en,
        budget: Number(m.budget),
        spent: Number(m.spent),
        status: m.status,
        ministerUserId: m.minister_user_id,
      },
      staff: { total: staff.rows[0].total, payroll: Number(staff.rows[0].payroll) },
      reports: reports.rows,
      canManage: isKing || req.user.permissions.includes('ministry.manage'),
    });
  }),
);

export default router;
