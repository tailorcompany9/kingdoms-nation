// Central runtime configuration. Every value comes from the environment;
// nothing secret is ever baked into the client bundle.
export const config = {
  env: process.env.NODE_ENV || 'development',
  isProd: (process.env.NODE_ENV || 'development') === 'production',
  port: Number(process.env.PORT || 8080),
  databaseUrl: process.env.DATABASE_URL || '',
  sessionCookieName: 'kds_sid',
  sessionTtlDays: Number(process.env.SESSION_TTL_DAYS || 30),
  kingEmail: String(process.env.KING_EMAIL || '').trim().toLowerCase(),
  kingClaimCode: String(process.env.KING_CLAIM_CODE || '').trim(),
  mfaKey: String(process.env.MFA_KEY || ''),
  appName: 'KINGDOMS',
  version: '0.1.0-phase1',
};

if (!config.databaseUrl && config.env !== 'test') {
  console.warn('[config] DATABASE_URL is not set — the server will start but every data route will fail.');
}
