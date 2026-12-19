import { Router } from 'express';
import { pool } from '../db/pool.js';
import { asyncHandler } from '../lib/errors.js';

const router = Router();

/**
 * Public state snapshot: everything here is read from the database, nothing is
 * hard-coded in the client.
 */
router.get(
  '/',
  asyncHandler(async (_req, res) => {
    const [nation, cities, roles, stats] = await Promise.all([
      pool.query(
        `SELECT name_ar, name_en, motto_ar, motto_en, founded_at, currency_code, currency_ar, currency_en,
                capital_city_code, monarch_user_id
           FROM nation_state WHERE id = 1`,
      ),
      pool.query(
        `SELECT code, name_ar, name_en, kind, population, area_km2, budget, is_capital
           FROM cities ORDER BY is_capital DESC, population DESC`,
      ),
      pool.query(`SELECT code, name_ar, name_en, rank FROM roles ORDER BY rank DESC`),
      pool.query(
        `SELECT
           (SELECT count(*)::int FROM users WHERE status = 'active') AS citizens,
           (SELECT count(*)::int FROM properties WHERE deleted_at IS NULL) AS properties,
           (SELECT count(*)::int FROM companies WHERE status <> 'closed') AS companies,
           (SELECT count(*)::int FROM land_parcels) AS land_parcels,
           (SELECT count(*)::int FROM sim_events) AS sim_events,
           (SELECT coalesce(sum(balance), 0) FROM bank_accounts) AS money_in_circulation`,
      ),
    ]);

    const n = nation.rows[0] || {};
    res.json({
      nation: {
        nameAr: n.name_ar,
        nameEn: n.name_en,
        mottoAr: n.motto_ar,
        mottoEn: n.motto_en,
        foundedAt: n.founded_at,
        currency: { code: n.currency_code, nameAr: n.currency_ar, nameEn: n.currency_en },
        capitalCityCode: n.capital_city_code,
        hasMonarch: Boolean(n.monarch_user_id),
      },
      cities: cities.rows.map((c) => ({
        code: c.code,
        nameAr: c.name_ar,
        nameEn: c.name_en,
        kind: c.kind,
        population: Number(c.population),
        areaKm2: Number(c.area_km2),
        budget: Number(c.budget),
        isCapital: c.is_capital,
      })),
      roles: roles.rows.map((r) => ({ code: r.code, nameAr: r.name_ar, nameEn: r.name_en, rank: r.rank })),
      stats: {
        citizens: stats.rows[0].citizens,
        properties: stats.rows[0].properties,
        companies: stats.rows[0].companies,
        landParcels: stats.rows[0].land_parcels,
        simEvents: stats.rows[0].sim_events,
        moneyInCirculation: Number(stats.rows[0].money_in_circulation),
      },
      build: { phase: 1, label: 'تأسيس الدولة: الهوية، الحسابات، الملكية الأساسية' },
    });
  }),
);

export default router;
