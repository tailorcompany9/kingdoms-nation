import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';

const hasDb = Boolean(process.env.DATABASE_URL);
const skip = hasDb ? false : 'DATABASE_URL is not set — integration tests need a Postgres database';

function codeFor(secret, base32Decode, at = Date.now()) {
  const step = Math.floor(at / 30000);
  const buf = Buffer.alloc(8);
  buf.writeUInt32BE(0, 0);
  buf.writeUInt32BE(step, 4);
  const digest = createHmac('sha1', base32Decode(secret)).update(buf).digest();
  const offset = digest[digest.length - 1] & 15;
  const n =
    ((digest[offset] & 127) << 24) | (digest[offset + 1] << 16) | (digest[offset + 2] << 8) | digest[offset + 3];
  return String(n % 1000000).padStart(6, '0');
}

test('the King cannot get a session without a second factor', { skip }, async () => {
  process.env.NODE_ENV = process.env.NODE_ENV || 'production';
  const { migrate } = await import('../server/src/db/migrate.js');
  await migrate({ log: false });
  const { createApp } = await import('../server/src/app.js');
  const { pool } = await import('../server/src/db/pool.js');
  const { base32Decode } = await import('../server/src/lib/totp.js');

  const app = createApp();
  const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  const king = `k_${Date.now().toString(36)}`;
  const plain = `p_${Date.now().toString(36)}`;

  const post = (path, body, cookie) =>
    fetch(`${base}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: base, ...(cookie ? { Cookie: cookie } : {}) },
      body: JSON.stringify(body),
    });

  try {
    const reg = await post('/api/auth/register', {
      username: king,
      email: `${king}@example.com`,
      password: 'Kingdom#2026king',
      displayName: 'ملك اختبار',
      cityCode: 'capital',
      locale: 'ar',
    });
    assert.equal(reg.status, 201);

    await pool.query(
      `INSERT INTO user_roles (user_id, role_code) SELECT id, 'king' FROM users WHERE username = $1 ON CONFLICT DO NOTHING`,
      [king],
    );
    await pool.query('UPDATE users SET mfa_required = true WHERE username = $1', [king]);

    // Password alone is not enough: the server hands back a challenge, not a session.
    const login1 = await post('/api/auth/login', { identifier: king, password: 'Kingdom#2026king' });
    const l1 = await login1.json();
    assert.equal(l1.mfa, 'enroll_required');
    assert.equal(login1.headers.getSetCookie().length, 0, 'no session cookie before the second factor');

    const enroll = await post('/api/auth/mfa/enroll', { challenge: l1.challenge });
    const enrollment = await enroll.json();
    assert.ok(enrollment.qrDataUrl?.startsWith('data:image/png'));
    assert.ok(enrollment.secret.length >= 16);

    const wrong = await post('/api/auth/mfa/enroll/confirm', { challenge: l1.challenge, code: '000000' });
    assert.equal(wrong.status, 401);

    const confirm = await post('/api/auth/mfa/enroll/confirm', {
      challenge: l1.challenge,
      code: codeFor(enrollment.secret, base32Decode),
    });
    assert.equal(confirm.status, 200);
    const confirmed = await confirm.json();
    assert.equal(confirmed.recoveryCodes.length, 10);
    const cookie = confirm.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
    assert.match(cookie, /kds_sid=/);

    const royal = await fetch(`${base}/api/royal/summary`, { headers: { Cookie: cookie } });
    assert.equal(royal.status, 200, 'the King reaches the royal dashboard');

    // A second sign-in requires the code, and a recovery code works once.
    const login2 = await post('/api/auth/login', { identifier: king, password: 'Kingdom#2026king' });
    const l2 = await login2.json();
    assert.equal(l2.mfa, 'code_required');

    const recovery = await post('/api/auth/mfa/verify', { challenge: l2.challenge, code: confirmed.recoveryCodes[0] });
    assert.equal(recovery.status, 200);

    const login3 = await post('/api/auth/login', { identifier: king, password: 'Kingdom#2026king' });
    const l3 = await login3.json();
    const reused = await post('/api/auth/mfa/verify', { challenge: l3.challenge, code: confirmed.recoveryCodes[0] });
    assert.equal(reused.status, 401, 'a recovery code cannot be used twice');

    // A citizen never reaches the royal dashboard.
    const citizen = await post('/api/auth/register', {
      username: plain,
      email: `${plain}@example.com`,
      password: 'Kingdom#2026plain',
      displayName: 'مواطن اختبار',
      cityCode: 'capital',
      locale: 'ar',
    });
    const citizenCookie = citizen.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
    const royalCitizen = await fetch(`${base}/api/royal/summary`, { headers: { Cookie: citizenCookie } });
    assert.equal(royalCitizen.status, 403);
  } finally {
    try {
      await pool.query('DELETE FROM users WHERE username IN ($1, $2)', [king, plain]);
    } catch (cleanupError) {
      console.error('[test] cleanup failed', cleanupError.message);
    }
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
    await pool.end();
  }
});
