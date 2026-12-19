import { config } from '../config.js';
import { pool, withTx } from '../db/pool.js';
import { hashPassword, verifyPassword } from '../lib/password.js';
import { accountNumber, newSessionToken, sha256 } from '../lib/tokens.js';
import { audit } from '../lib/audit.js';
import { badRequest, conflict, HttpError, unauthorized } from '../lib/errors.js';
import { cleanText, isEmail, isUsername, normalizeEmail, passwordIssues } from '../lib/validate.js';

const MAX_FAILED = 8;
const LOCK_MINUTES = 15;

const SESSION_TTL_SQL = `${config.sessionTtlDays} days`;

export async function createSession(userId, { ip, userAgent }) {
  const token = newSessionToken();
  const { rows } = await pool.query(
    `INSERT INTO sessions (user_id, token_hash, expires_at, ip, user_agent)
     VALUES ($1, $2, now() + $3::interval, $4, $5)
     RETURNING id, expires_at`,
    [userId, sha256(token), SESSION_TTL_SQL, ip || null, (userAgent || '').slice(0, 300)],
  );
  return { token, sessionId: rows[0].id, expiresAt: rows[0].expires_at };
}

async function validCityCode(code) {
  if (!code) return null;
  const { rows } = await pool.query('SELECT code FROM cities WHERE code = $1', [code]);
  return rows.length ? code : null;
}

export async function register({ username, email, password, displayName, cityCode, locale, ip }) {
  const uname = String(username || '').trim();
  const mail = normalizeEmail(email);
  const name = cleanText(displayName, { min: 2, max: 48 });
  const lang = locale === 'en' ? 'en' : 'ar';

  if (!isUsername(uname)) throw badRequest('invalid_username');
  if (!isEmail(mail)) throw badRequest('invalid_email');
  if (!name) throw badRequest('invalid_display_name');
  const pwIssues = passwordIssues(password);
  if (pwIssues.length) throw badRequest('weak_password', { issues: pwIssues });
  const city = await validCityCode(cityCode);
  if (!city) throw badRequest('invalid_city');

  const passwordHash = await hashPassword(password);

  try {
    const result = await withTx(async (client) => {
      const { rows: userRows } = await client.query(
        `INSERT INTO users (username, email, password_hash, locale)
         VALUES ($1, $2, $3, $4)
         RETURNING id, username, email, locale, created_at`,
        [uname, mail, passwordHash, lang],
      );
      const user = userRows[0];

      await client.query(
        `INSERT INTO profiles (user_id, display_name, city_code) VALUES ($1, $2, $3)`,
        [user.id, name, city],
      );

      const account = accountNumber();
      const { rows: accRows } = await client.query(
        `INSERT INTO bank_accounts (owner_type, owner_id, account_no, currency_code, balance)
         VALUES ('player', $1, $2, 'KGD', 0)
         RETURNING id, account_no`,
        [user.id, account],
      );

      await client.query(`INSERT INTO user_roles (user_id, role_code) VALUES ($1, 'citizen')`, [user.id]);
      await client.query(
        `INSERT INTO citizens (user_id, city_code, status, joined_at) VALUES ($1, $2, 'active', now())`,
        [user.id, city],
      );

      await audit(client, {
        actorId: user.id,
        action: 'account.registered',
        entityType: 'user',
        entityId: user.id,
        metadata: { city, accountNo: accRows[0].account_no },
        ip,
      });

      return { user, accountNo: accRows[0].account_no };
    });

    return result;
  } catch (err) {
    if (err.code === '23505' || err.code === '23000' || err.code === '23514') {
      const constraint = String(err.constraint || '');
      if (constraint.includes('email')) throw conflict('email_taken');
      if (constraint.includes('username')) throw conflict('username_taken');
      throw conflict('account_exists');
    }
    throw err;
  }
}

export async function login({ identifier, password, ip, userAgent, skipSession = false }) {
  const id = String(identifier || '').trim();
  if (!id || !password) throw badRequest('missing_credentials');

  const { rows } = await pool.query(
    `SELECT id, username, email, password_hash, status, failed_attempts, locked_until
       FROM users
      WHERE lower(username) = lower($1) OR lower(email) = lower($1)
      LIMIT 1`,
    [id],
  );

  if (rows.length === 0) {
    await pool.query(`INSERT INTO login_attempts (identifier, ip, success) VALUES ($1, $2, false)`, [id, ip || null]);
    throw unauthorized('invalid_credentials');
  }

  const user = rows[0];
  if (user.status !== 'active') throw unauthorized('account_suspended');
  if (user.locked_until && new Date(user.locked_until) > new Date()) {
    throw new HttpError(423, 'account_locked', 'account_locked');
  }

  const ok = await verifyPassword(password, user.password_hash);
  if (!ok) {
    const failed = user.failed_attempts + 1;
    const lock = failed >= MAX_FAILED;
    await pool.query(
      `UPDATE users
          SET failed_attempts = $2,
              locked_until = CASE WHEN $3 THEN now() + ($4 || ' minutes')::interval ELSE locked_until END
        WHERE id = $1`,
      [user.id, failed, lock, String(LOCK_MINUTES)],
    );
    await pool.query(`INSERT INTO login_attempts (identifier, ip, success) VALUES ($1, $2, false)`, [id, ip || null]);
    await audit(null, {
      actorId: user.id,
      action: lock ? 'auth.locked' : 'auth.login_failed',
      entityType: 'user',
      entityId: user.id,
      ip,
    });
    throw unauthorized('invalid_credentials');
  }

  await pool.query(
    `UPDATE users SET failed_attempts = 0, locked_until = NULL, last_login_at = now() WHERE id = $1`,
    [user.id],
  );
  await pool.query(`INSERT INTO login_attempts (identifier, ip, success) VALUES ($1, $2, true)`, [id, ip || null]);

  const session = skipSession ? null : await createSession(user.id, { ip, userAgent });
  await audit(null, {
    actorId: user.id,
    action: 'auth.password_ok',
    entityType: 'session',
    entityId: session ? session.sessionId : null,
    ip,
  });
  return { user, session };
}

export async function logout(sessionId, userId, ip) {
  if (!sessionId) return;
  await pool.query(`UPDATE sessions SET revoked_at = now() WHERE id = $1`, [sessionId]);
  await audit(null, { actorId: userId, action: 'auth.logout', entityType: 'session', entityId: sessionId, ip });
}

export async function changePassword({ userId, currentPassword, newPassword, keepSessionId, ip }) {
  const { rows } = await pool.query('SELECT password_hash FROM users WHERE id = $1', [userId]);
  if (rows.length === 0) throw unauthorized();
  const ok = await verifyPassword(currentPassword, rows[0].password_hash);
  if (!ok) throw badRequest('current_password_wrong');
  const issues = passwordIssues(newPassword);
  if (issues.length) throw badRequest('weak_password', { issues });

  const hash = await hashPassword(newPassword);
  await withTx(async (client) => {
    await client.query('UPDATE users SET password_hash = $2, updated_at = now() WHERE id = $1', [userId, hash]);
    await client.query(
      `UPDATE sessions SET revoked_at = now()
        WHERE user_id = $1 AND revoked_at IS NULL AND id <> $2`,
      [userId, keepSessionId],
    );
    await audit(client, { actorId: userId, action: 'auth.password_changed', entityType: 'user', entityId: userId, ip });
  });
}

export async function grantKingIfConfigured() {
  if (!config.kingEmail) return null;
  const { rows } = await pool.query('SELECT id FROM users WHERE lower(email) = $1', [config.kingEmail]);
  if (rows.length === 0) return null;
  await withTx(async (client) => {
    await client.query(
      `INSERT INTO user_roles (user_id, role_code) VALUES ($1, 'king') ON CONFLICT DO NOTHING`,
      [rows[0].id],
    );
    await client.query('UPDATE users SET mfa_required = true WHERE id = $1', [rows[0].id]);
    await client.query(
      `UPDATE nation_state SET monarch_user_id = $1, updated_at = now() WHERE id = 1`,
      [rows[0].id],
    );
    await audit(client, { actorId: rows[0].id, action: 'royal.granted', entityType: 'user', entityId: rows[0].id, metadata: { via: 'boot_bootstrap' } });
  });
  return rows[0].id;
}
