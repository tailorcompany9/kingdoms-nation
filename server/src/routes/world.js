import { Router } from 'express';
import { asyncHandler } from '../lib/errors.js';
import { requireAuth } from '../middleware/session.js';
import { ensureWorld, worldSnapshot } from '../services/worldgen.js';
import { pool } from '../db/pool.js';

const router = Router();

router.get(
  '/:city?',
  requireAuth,
  asyncHandler(async (req, res) => {
    const cityCode = String(req.params.city || 'capital');
    await ensureWorld(cityCode);
    const snapshot = await worldSnapshot(cityCode);
    if (!snapshot) return res.status(404).json({ error: { code: 'city_not_found' } });

    const { rows } = await pool.query(
      `SELECT id, channel, body, x, z, created_at, user_id FROM chat_messages
        WHERE city_code = $1 ORDER BY id DESC LIMIT 30`,
      [cityCode],
    );
    const names = await pool.query(
      `SELECT u.id, u.username, p.display_name FROM users u LEFT JOIN profiles p ON p.user_id = u.id
        WHERE u.id = ANY($1::uuid[])`,
      [rows.map((r) => r.user_id).filter(Boolean)],
    );
    const byId = new Map(names.rows.map((n) => [n.id, n.display_name || n.username]));

    res.json({
      ...snapshot,
      chat: rows
        .reverse()
        .map((m) => ({
          id: String(m.id),
          channel: m.channel,
          body: m.body,
          name: byId.get(m.user_id) || '—',
          x: m.x ? Number(m.x) : null,
          z: m.z ? Number(m.z) : null,
          at: m.created_at,
        })),
    });
  }),
);

export default router;
