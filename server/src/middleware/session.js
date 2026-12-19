import { config } from '../config.js';
import { pool } from '../db/pool.js';
import { sha256 } from '../lib/tokens.js';
import { HttpError, unauthorized, forbidden } from '../lib/errors.js';

export function parseCookies(header) {
  const out = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const value = part.slice(idx + 1).trim();
    if (key) out[key] = decodeURIComponent(value);
  }
  return out;
}

export function setSessionCookie(res, token, maxAgeSeconds) {
  const parts = [
    `${config.sessionCookieName}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAgeSeconds}`,
  ];
  if (config.isProd) parts.push('Secure');
  res.setHeader('Set-Cookie', parts.join('; '));
}

export function clearSessionCookie(res) {
  const parts = [`${config.sessionCookieName}=`, 'Path=/', 'HttpOnly', 'SameSite=Lax', 'Max-Age=0'];
  if (config.isProd) parts.push('Secure');
  res.setHeader('Set-Cookie', parts.join('; '));
}

export function sessionTokenFromRequest(req) {
  return parseCookies(req.headers.cookie)[config.sessionCookieName] || null;
}

/**
 * Resolve the caller from the session cookie. Identity and permissions are read
 * from the database on every request — the browser never tells us who it is.
 */
export async function attachSession(req, _res, next) {
  try {
    const token = sessionTokenFromRequest(req);
    if (!token) return next();
    const { rows } = await pool.query(
      `SELECT s.id AS session_id,
              u.id, u.username, u.email, u.locale, u.status,
              p.display_name, p.city_code, p.bio, p.joined_at,
              s.expires_at
         FROM sessions s
         JOIN users u ON u.id = s.user_id
         LEFT JOIN profiles p ON p.user_id = u.id
        WHERE s.token_hash = $1
          AND s.revoked_at IS NULL
          AND s.expires_at > now()`,
      [sha256(token)],
    );
    if (rows.length === 0) return next();
    const row = rows[0];
    if (row.status !== 'active') return next();

    const { rows: roleRows } = await pool.query(
      `SELECT ur.role_code, r.rank, ur.scope_ministry, ur.scope_rank
         FROM user_roles ur JOIN roles r ON r.code = ur.role_code
        WHERE ur.user_id = $1
        ORDER BY r.rank DESC`,
      [row.id],
    );
    const roles = roleRows.map((r) => r.role_code);
    const ministries = roleRows.map((r) => r.scope_ministry).filter(Boolean);
    const rankTier = roleRows.reduce((max, r) => Math.max(max, r.scope_rank ?? 0), 0);
    let permissions = [];
    if (roles.length) {
      const { rows: permRows } = await pool.query(
        `SELECT DISTINCT permission_code FROM role_permissions WHERE role_code = ANY($1::text[])`,
        [roles],
      );
      permissions = permRows.map((p) => p.permission_code);
    }

    req.user = {
      id: row.id,
      username: row.username,
      email: row.email,
      locale: row.locale,
      displayName: row.display_name,
      cityCode: row.city_code,
      bio: row.bio,
      joinedAt: row.joined_at,
      roles,
      ministries,
      rankTier,
      permissions,
      sessionId: row.session_id,
    };
    req.sessionToken = token;

    // Touch the session at most once a minute to keep writes cheap.
    pool
      .query(`UPDATE sessions SET last_seen_at = now() WHERE id = $1 AND last_seen_at < now() - interval '1 minute'`, [row.session_id])
      .catch(() => {});
    return next();
  } catch (err) {
    return next(err);
  }
}

export function requireAuth(req, _res, next) {
  if (!req.user) return next(unauthorized());
  return next();
}

export function requirePermission(permission) {
  return (req, _res, next) => {
    if (!req.user) return next(unauthorized());
    if (!req.user.permissions.includes(permission)) {
      return next(new HttpError(403, 'permission_denied', 'permission_denied', { permission }));
    }
    return next();
  };
}

export function requireRole(role) {
  return (req, _res, next) => {
    if (!req.user) return next(unauthorized());
    if (!req.user.roles.includes(role)) return next(forbidden('role_required'));
    return next();
  };
}

/**
 * Mutating requests must come from our own origin. Combined with SameSite=Lax
 * cookies this blocks cross-site form posts.
 */
export function sameOriginOnly(req, _res, next) {
  if (!['POST', 'PATCH', 'PUT', 'DELETE'].includes(req.method)) return next();
  const origin = req.headers.origin;
  if (!origin) return next(); // same-origin fetch without Origin (older browsers) — cookie still SameSite=Lax
  const host = req.headers['x-forwarded-host'] || req.headers.host;
  try {
    if (new URL(origin).host === host) return next();
  } catch {
    /* fall through */
  }
  return next(new HttpError(403, 'cross_origin_blocked'));
}
