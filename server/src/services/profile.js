import { pool, withTx } from '../db/pool.js';
import { audit } from '../lib/audit.js';
import { badRequest, notFound } from '../lib/errors.js';
import { cleanText } from '../lib/validate.js';

const LOCALES = ['ar', 'en'];

export async function getProfile(userId) {
  const { rows } = await pool.query(
    `SELECT u.id, u.username, u.email, u.locale, u.status, u.created_at, u.last_login_at,
            p.display_name, p.bio, p.city_code, p.joined_at, p.reputation,
            c.name_ar AS city_name_ar, c.name_en AS city_name_en, c.kind AS city_kind,
            b.account_no, b.balance, b.currency_code,
            (SELECT count(*)::int FROM properties pr WHERE pr.owner_user_id = u.id AND pr.deleted_at IS NULL) AS property_count,
            (SELECT count(*)::int FROM companies co WHERE co.owner_user_id = u.id AND co.status <> 'closed') AS company_count,
            (SELECT count(*)::int FROM employments em WHERE em.user_id = u.id AND em.status = 'active') AS employment_count
       FROM users u
       JOIN profiles p ON p.user_id = u.id
       LEFT JOIN cities c ON c.code = p.city_code
       LEFT JOIN bank_accounts b ON b.owner_type = 'player' AND b.owner_id = u.id
      WHERE u.id = $1`,
    [userId],
  );
  if (rows.length === 0) throw notFound('profile_not_found');
  const row = rows[0];
  return {
    id: row.id,
    username: row.username,
    email: row.email,
    displayName: row.display_name,
    bio: row.bio,
    locale: row.locale,
    city: row.city_code
      ? { code: row.city_code, nameAr: row.city_name_ar, nameEn: row.city_name_en, kind: row.city_kind }
      : null,
    joinedAt: row.joined_at || row.created_at,
    lastLoginAt: row.last_login_at,
    reputation: row.reputation,
    wallet: row.account_no
      ? { accountNo: row.account_no, balance: Number(row.balance), currency: row.currency_code }
      : null,
    counters: {
      properties: row.property_count,
      companies: row.company_count,
      employments: row.employment_count,
    },
  };
}

export async function updateProfile({ userId, displayName, bio, cityCode, locale, ip }) {
  const updates = [];
  const params = [];
  let idx = 1;

  if (displayName !== undefined) {
    const name = cleanText(displayName, { min: 2, max: 48 });
    if (!name) throw badRequest('invalid_display_name');
    updates.push(`display_name = $${idx++}`);
    params.push(name);
  }
  if (bio !== undefined) {
    const text = String(bio ?? '').trim();
    if (text.length > 280) throw badRequest('bio_too_long');
    updates.push(`bio = $${idx++}`);
    params.push(text || null);
  }
  if (cityCode !== undefined) {
    const { rows } = await pool.query('SELECT code FROM cities WHERE code = $1', [cityCode]);
    if (rows.length === 0) throw badRequest('invalid_city');
    updates.push(`city_code = $${idx++}`);
    params.push(cityCode);
    await pool.query(`UPDATE citizens SET city_code = $2, updated_at = now() WHERE user_id = $1`, [userId, cityCode]);
  }
  if (locale !== undefined) {
    if (!LOCALES.includes(locale)) throw badRequest('invalid_locale');
    await pool.query('UPDATE users SET locale = $2, updated_at = now() WHERE id = $1', [userId, locale]);
  }
  if (updates.length) {
    params.push(userId);
    await withTx(async (client) => {
      await client.query(`UPDATE profiles SET ${updates.join(', ')}, updated_at = now() WHERE user_id = $${idx}`, params);
      await audit(client, { actorId: userId, action: 'profile.updated', entityType: 'profile', entityId: userId, metadata: { fields: updates.map((u) => u.split(' =')[0]) }, ip });
    });
  }
  return getProfile(userId);
}

export async function myAuditTrail(userId, limit = 30) {
  const { rows } = await pool.query(
    `SELECT id, action, entity_type, entity_id, metadata, created_at
       FROM audit_log
      WHERE actor_user_id = $1
      ORDER BY id DESC
      LIMIT $2`,
    [userId, Math.min(Number(limit) || 30, 100)],
  );
  return rows;
}
