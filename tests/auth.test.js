import test from 'node:test';
import assert from 'node:assert/strict';

const hasDb = Boolean(process.env.DATABASE_URL);
const skip = hasDb ? false : 'DATABASE_URL is not set — integration tests need a Postgres database';

test('password hashing is salted and verifies', async () => {
  const { hashPassword, verifyPassword } = await import('../server/src/lib/password.js');
  const a = await hashPassword('Kingdom#2026test');
  const b = await hashPassword('Kingdom#2026test');
  assert.notEqual(a, b, 'two hashes of the same password must differ (random salt)');
  assert.equal(await verifyPassword('Kingdom#2026test', a), true);
  assert.equal(await verifyPassword('Kingdom#2026other', a), false);
  assert.equal(await verifyPassword('Kingdom#2026test', 'garbage'), false);
});

test('input validation rejects weak or malformed values', async () => {
  const { isEmail, isUsername, passwordIssues } = await import('../server/src/lib/validate.js');
  assert.equal(isEmail('Citizen@Example.com'), true);
  assert.equal(isEmail('not-an-email'), false);
  assert.equal(isUsername('citizen_1'), true);
  assert.equal(isUsername('a'), false);
  assert.equal(isUsername('bad name'), false);
  assert.deepEqual(passwordIssues('short1'), ['password_too_short']);
  assert.ok(passwordIssues('onlylettershere').includes('password_needs_letter_and_digit'));
  assert.ok(passwordIssues('password123').includes('password_too_common'));
  assert.deepEqual(passwordIssues('Kingdom#2026test'), []);
});

test('register, sign in, read profile, and the royal guard', { skip }, async () => {
  process.env.NODE_ENV = process.env.NODE_ENV || 'production';
  const { migrate } = await import('../server/src/db/migrate.js');
  await migrate({ log: false });
  const { createApp } = await import('../server/src/app.js');
  const { pool } = await import('../server/src/db/pool.js');

  const app = createApp();
  const server = app.listen(0);
  const port = server.address().port;
  const base = `http://127.0.0.1:${port}`;
  const username = `t_${Date.now().toString(36)}`;

  try {
    const reg = await fetch(`${base}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: base },
      body: JSON.stringify({
        username,
        email: `${username}@example.com`,
        password: 'Kingdom#2026test',
        displayName: 'مواطن اختبار',
        cityCode: 'capital',
        locale: 'ar',
      }),
    });
    assert.equal(reg.status, 201);
    const identity = await reg.json();
    assert.equal(identity.profile.username, username);
    assert.equal(identity.profile.wallet.balance, 0);
    assert.deepEqual(identity.roles.map((r) => r.code), ['citizen']);

    const cookie = reg.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
    assert.match(cookie, /kds_sid=/);

    const me = await fetch(`${base}/api/auth/me`, { headers: { Cookie: cookie } });
    assert.equal(me.status, 200);
    assert.equal((await me.json()).profile.username, username);

    const badLogin = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: base },
      body: JSON.stringify({ identifier: username, password: 'wrong-password-1' }),
    });
    assert.equal(badLogin.status, 401);

    const goodLogin = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: base },
      body: JSON.stringify({ identifier: `${username}@example.com`, password: 'Kingdom#2026test' }),
    });
    assert.equal(goodLogin.status, 200);

    const royal = await fetch(`${base}/api/royal/summary`, { headers: { Cookie: cookie } });
    assert.equal(royal.status, 403, 'a citizen must never reach the royal dashboard');

    const crossOrigin = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'https://evil.example' },
      body: JSON.stringify({ identifier: username, password: 'Kingdom#2026test' }),
    });
    assert.equal(crossOrigin.status, 403, 'writes from another origin are refused');

    const meta = await fetch(`${base}/api/meta`);
    assert.equal(meta.status, 200);
    const metaBody = await meta.json();
    assert.ok(metaBody.cities.length >= 1);
    assert.ok(metaBody.stats.citizens >= 1);
  } finally {
    try {
      await pool.query('DELETE FROM users WHERE username = $1', [username]);
    } catch (cleanupError) {
      console.error('[test] cleanup failed', cleanupError.message);
    }
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
    await pool.end();
  }
});
