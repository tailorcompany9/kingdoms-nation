import QRCode from 'qrcode';
import { config } from '../config.js';
import { pool, withTx } from '../db/pool.js';
import { audit } from '../lib/audit.js';
import { badRequest, HttpError } from '../lib/errors.js';
import { newSessionToken, sha256 } from '../lib/tokens.js';
import {
  decryptSecret,
  encryptSecret,
  generateRecoveryCode,
  generateSecret,
  hashRecoveryCode,
  otpauthUrl,
  safeEqual,
  verifyTotp,
} from '../lib/totp.js';

const CHALLENGE_TTL_MINUTES = 10;
const MAX_ATTEMPTS = 6;

export async function createChallenge(userId, kind) {
  const token = newSessionToken();
  const { rows } = await pool.query(
    `INSERT INTO mfa_challenges (user_id, kind, token_hash, expires_at)
     VALUES ($1, $2, $3, now() + ($4 || ' minutes')::interval)
     RETURNING id`,
    [userId, kind, sha256(token), String(CHALLENGE_TTL_MINUTES)],
  );
  return { challenge: token, id: rows[0].id };
}

export async function loadChallenge(token, userId, kind) {
  if (!token) throw new HttpError(401, 'mfa_challenge_invalid');
  const { rows } = await pool.query(
    `SELECT id, user_id, kind, attempts, expires_at, consumed_at
       FROM mfa_challenges
      WHERE token_hash = $1 AND user_id = $2 AND kind = $3`,
    [sha256(token), userId, kind],
  );
  const row = rows[0];
  if (!row || row.consumed_at || new Date(row.expires_at) < new Date()) {
    throw new HttpError(401, 'mfa_challenge_expired');
  }
  if (row.attempts >= MAX_ATTEMPTS) throw new HttpError(429, 'mfa_too_many_attempts');
  return row;
}

export async function findChallenge(token) {
  if (!token) throw new HttpError(401, 'mfa_challenge_invalid');
  const { rows } = await pool.query(
    `SELECT c.id, c.user_id, c.kind, c.attempts, c.expires_at, c.consumed_at, u.username, u.email, u.locale
       FROM mfa_challenges c JOIN users u ON u.id = c.user_id
      WHERE c.token_hash = $1`,
    [sha256(token)],
  );
  const row = rows[0];
  if (!row || row.consumed_at || new Date(row.expires_at) < new Date()) {
    throw new HttpError(401, 'mfa_challenge_expired');
  }
  if (row.attempts >= MAX_ATTEMPTS) throw new HttpError(429, 'mfa_too_many_attempts');
  return row;
}

export async function bumpAttempts(challengeId) {
  await pool.query('UPDATE mfa_challenges SET attempts = attempts + 1 WHERE id = $1', [challengeId]);
}

export async function consumeChallenge(challengeId) {
  await pool.query('UPDATE mfa_challenges SET consumed_at = now() WHERE id = $1', [challengeId]);
}

export async function mfaState(userId) {
  const { rows } = await pool.query(
    `SELECT confirmed_at, secret_enc FROM user_mfa WHERE user_id = $1`,
    [userId],
  );
  const { rows: userRows } = await pool.query('SELECT mfa_required FROM users WHERE id = $1', [userId]);
  return {
    required: Boolean(userRows[0]?.mfa_required),
    enrolled: Boolean(rows[0]?.confirmed_at),
    hasSecret: Boolean(rows[0]?.secret_enc),
  };
}

/** Begin enrollment: create (or reuse) a pending secret and return the QR payload. */
export async function startEnrollment(userId, account) {
  const { rows } = await pool.query('SELECT secret_enc, confirmed_at FROM user_mfa WHERE user_id = $1', [userId]);
  let secret;
  if (rows[0]?.confirmed_at) {
    throw badRequest('mfa_already_enrolled');
  }
  if (rows[0]?.secret_enc) {
    secret = decryptSecret(rows[0].secret_enc);
  } else {
    secret = generateSecret();
    await pool.query(
      `INSERT INTO user_mfa (user_id, secret_enc) VALUES ($1, $2)
       ON CONFLICT (user_id) DO UPDATE SET secret_enc = EXCLUDED.secret_enc`,
      [userId, encryptSecret(secret)],
    );
  }
  const url = otpauthUrl({ secret, account });
  const qrDataUrl = await QRCode.toDataURL(url, { margin: 1, width: 240 });
  return { secret, otpauthUrl: url, qrDataUrl };
}

export async function confirmEnrollment(userId, code, ip) {
  const { rows } = await pool.query('SELECT secret_enc, confirmed_at FROM user_mfa WHERE user_id = $1', [userId]);
  if (!rows[0]?.secret_enc) throw badRequest('mfa_not_started');
  if (rows[0].confirmed_at) throw badRequest('mfa_already_enrolled');
  const secret = decryptSecret(rows[0].secret_enc);
  const step = verifyTotp(secret, code);
  if (step === null) return { ok: false };

  const codes = Array.from({ length: 10 }, () => generateRecoveryCode());
  await withTx(async (client) => {
    await client.query('UPDATE user_mfa SET confirmed_at = now(), last_step = $2 WHERE user_id = $1', [userId, step]);
    await client.query('DELETE FROM mfa_recovery_codes WHERE user_id = $1', [userId]);
    for (const c of codes) {
      await client.query('INSERT INTO mfa_recovery_codes (user_id, code_hash) VALUES ($1, $2)', [userId, hashRecoveryCode(c)]);
    }
    await audit(client, { actorId: userId, action: 'auth.mfa_enrolled', entityType: 'user', entityId: userId, ip });
  });
  return { ok: true, recoveryCodes: codes };
}

/** Verify a TOTP code or a one-time recovery code. */
export async function verifySecondFactor(userId, code, ip) {
  const { rows } = await pool.query('SELECT secret_enc, confirmed_at, last_step FROM user_mfa WHERE user_id = $1', [userId]);
  const row = rows[0];
  if (!row?.confirmed_at) throw badRequest('mfa_not_enrolled');

  const cleaned = String(code || '').trim().toUpperCase();
  if (/^\d{6}$/.test(cleaned)) {
    const secret = decryptSecret(row.secret_enc);
    const step = verifyTotp(secret, cleaned);
    if (step === null) return { ok: false };
    if (row.last_step && step <= Number(row.last_step)) return { ok: false, reason: 'code_reused' };
    await withTx(async (client) => {
      await client.query('UPDATE user_mfa SET last_step = $2 WHERE user_id = $1', [userId, step]);
      await audit(client, { actorId: userId, action: 'auth.mfa_verified', entityType: 'user', entityId: userId, ip });
    });
    return { ok: true, method: 'totp' };
  }

  const { rows: codeRows } = await pool.query(
    `SELECT id FROM mfa_recovery_codes
      WHERE user_id = $1 AND code_hash = $2 AND used_at IS NULL`,
    [userId, hashRecoveryCode(cleaned)],
  );
  if (codeRows.length === 0) return { ok: false };
  await withTx(async (client) => {
    await client.query('UPDATE mfa_recovery_codes SET used_at = now() WHERE id = $1', [codeRows[0].id]);
    await audit(client, { actorId: userId, action: 'auth.mfa_recovery_used', entityType: 'user', entityId: userId, ip });
  });
  return { ok: true, method: 'recovery' };
}

/** One-time activation of the royal account, bound to the configured email and claim code. */
export async function claimThrone({ userId, email, claimCode, ip }) {
  if (!config.kingEmail || !config.kingClaimCode) throw badRequest('royal_claim_disabled');
  if (String(email || '').toLowerCase() !== config.kingEmail) throw new HttpError(403, 'royal_email_mismatch');
  if (!safeEqual(String(claimCode || '').trim(), config.kingClaimCode)) {
    await audit(null, { actorId: userId, action: 'royal.claim_failed', entityType: 'user', entityId: userId, ip });
    throw new HttpError(403, 'royal_claim_invalid');
  }
  const { rows } = await pool.query('SELECT monarch_user_id FROM nation_state WHERE id = 1');
  if (rows[0]?.monarch_user_id && rows[0].monarch_user_id !== userId) throw new HttpError(409, 'throne_occupied');

  await withTx(async (client) => {
    await client.query(
      `INSERT INTO user_roles (user_id, role_code) VALUES ($1, 'king') ON CONFLICT DO NOTHING`,
      [userId],
    );
    await client.query('UPDATE users SET mfa_required = true WHERE id = $1', [userId]);
    await client.query('UPDATE nation_state SET monarch_user_id = $1, updated_at = now() WHERE id = 1', [userId]);
    await audit(client, { actorId: userId, action: 'royal.claimed', entityType: 'user', entityId: userId, ip });
  });
  return { ok: true };
}
