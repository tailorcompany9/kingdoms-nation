import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pool, withTx } from './pool.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../..');
const MIGRATIONS_DIR = path.join(root, 'db', 'migrations');
const SEED_DIR = path.join(root, 'db', 'seed');

async function ensureTable(client) {
  await client.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      name        text PRIMARY KEY,
      kind        text NOT NULL DEFAULT 'migration',
      applied_at  timestamptz NOT NULL DEFAULT now()
    )
  `);
}

async function listSql(dir) {
  try {
    const files = await readdir(dir);
    return files.filter((f) => f.endsWith('.sql')).sort();
  } catch {
    return [];
  }
}

async function applyDir(dir, kind) {
  const files = await listSql(dir);
  const applied = [];
  for (const file of files) {
    const name = `${kind}/${file}`;
    const { rowCount } = await pool.query('SELECT 1 FROM schema_migrations WHERE name = $1', [name]);
    if (rowCount > 0) continue;
    const sql = await readFile(path.join(dir, file), 'utf8');
    await withTx(async (client) => {
      await client.query(sql);
      await client.query('INSERT INTO schema_migrations (name, kind) VALUES ($1, $2)', [name, kind]);
    });
    applied.push(name);
  }
  return applied;
}

export async function migrate({ log = true } = {}) {
  await withTx(ensureTable);
  const migrations = await applyDir(MIGRATIONS_DIR, 'migration');
  const seeds = await applyDir(SEED_DIR, 'seed');
  if (log && (migrations.length || seeds.length)) {
    console.log('[migrate] applied:', [...migrations, ...seeds].join(', '));
  }
  return { migrations, seeds };
}
