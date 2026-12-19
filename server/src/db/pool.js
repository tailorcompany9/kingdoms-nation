import pg from 'pg';
import { config } from '../config.js';

const { Pool } = pg;

const needsSsl = /sslmode=require/.test(config.databaseUrl) || config.isProd;

export const pool = new Pool({
  connectionString: config.databaseUrl,
  ssl: needsSsl ? { rejectUnauthorized: false } : undefined,
  max: Number(process.env.PG_POOL_MAX || 10),
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 10_000,
});

pool.on('error', (err) => {
  console.error('[db] idle client error', err.message);
});

export function query(text, params) {
  return pool.query(text, params);
}

/**
 * Run a function inside a single database transaction.
 * Every money or property mutation in KINGDOMS goes through here: either all
 * of the writes land, or none of them do.
 */
export async function withTx(fn, isolation = 'READ COMMITTED') {
  const client = await pool.connect();
  try {
    await client.query(`BEGIN ISOLATION LEVEL ${isolation}`);
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch (rollbackErr) {
      console.error('[db] rollback failed', rollbackErr.message);
    }
    throw err;
  } finally {
    client.release();
  }
}

export async function health() {
  try {
    const { rows } = await pool.query('SELECT 1 AS ok, now() AS at');
    return { ok: rows[0].ok === 1, at: rows[0].at };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}
