import { config } from './config.js';
import { migrate } from './db/migrate.js';
import { pool } from './db/pool.js';
import { grantKingIfConfigured } from './services/auth.js';
import { createApp } from './app.js';
import { createServer } from 'node:http';
import { attachRealtime } from './realtime.js';
import { ensureWorld } from './services/worldgen.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function bootDatabase() {
  for (let attempt = 1; attempt <= 6; attempt += 1) {
    try {
      const result = await migrate();
      return result;
    } catch (err) {
      console.error(`[boot] database not ready (attempt ${attempt}/6):`, err.message);
      if (attempt === 6) throw err;
      await sleep(attempt * 2000);
    }
  }
  return null;
}

async function main() {
  if (!config.databaseUrl) {
    console.error('[boot] DATABASE_URL is missing. Refusing to start without a database.');
    process.exit(1);
  }

  await bootDatabase();
  const kingId = await grantKingIfConfigured();
  if (kingId) console.log('[boot] royal account granted to configured email');

  try {
    const world = await ensureWorld('capital');
    if (world?.built) console.log(`[boot] world built: ${world.buildings} buildings`);
  } catch (err) {
    console.error('[boot] world generation failed', err.message);
  }

  const app = createApp();
  const httpServer = createServer(app);
  attachRealtime(httpServer);
  const server = httpServer.listen(config.port, () => {
    console.log(`[boot] KINGDOMS ${config.version} listening on :${config.port} (${config.env})`);
  });

  const shutdown = async (signal) => {
    console.log(`[shutdown] ${signal} received`);
    server.close(async () => {
      await pool.end().catch(() => {});
      process.exit(0);
    });
    setTimeout(() => process.exit(0), 8000).unref();
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

main().catch((err) => {
  console.error('[boot] fatal', err);
  process.exit(1);
});
