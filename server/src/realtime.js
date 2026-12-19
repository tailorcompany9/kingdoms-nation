import { WebSocketServer } from 'ws';
import { pool } from './db/pool.js';
import { parseCookies } from './middleware/session.js';
import { sha256 } from './lib/tokens.js';
import { config } from './config.js';

const TICK_MS = 150;
const MAX_SPEED = 9; // metres per second, a little above a running player
const NEAR_RADIUS = 140;
const SPAWN = { x: 0, z: 58, rotation: Math.PI };

/** Live players, keyed by socket. */
const clients = new Map();

async function identify(req) {
  const token = parseCookies(req.headers.cookie)[config.sessionCookieName];
  if (!token) return null;
  const { rows } = await pool.query(
    `SELECT u.id, u.username, p.display_name, u.status
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       LEFT JOIN profiles p ON p.user_id = u.id
      WHERE s.token_hash = $1 AND s.revoked_at IS NULL AND s.expires_at > now()`,
    [sha256(token)],
  );
  const row = rows[0];
  if (!row || row.status !== 'active') return null;
  return { userId: row.id, username: row.username, name: row.display_name || row.username };
}

export function attachRealtime(server) {
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', async (ws, req) => {
    let who;
    try {
      who = await identify(req);
    } catch (err) {
      console.error('[ws] auth error', err.message);
    }
    if (!who) {
      ws.send(JSON.stringify({ type: 'error', code: 'auth_required' }));
      ws.close();
      return;
    }

    const state = { ...who, cityCode: 'capital', x: SPAWN.x, z: SPAWN.z, rotation: SPAWN.rotation, lastPersist: 0 };
    try {
      const { rows } = await pool.query(
        'SELECT x, z, rotation FROM player_presence WHERE user_id = $1',
        [who.userId],
      );
      if (rows[0]) {
        state.x = Number(rows[0].x);
        state.z = Number(rows[0].z);
        state.rotation = Number(rows[0].rotation);
      }
      await pool.query(
        `INSERT INTO player_presence (user_id, city_code, x, z, rotation, online, updated_at)
         VALUES ($1, 'capital', $2, $3, $4, true, now())
         ON CONFLICT (user_id) DO UPDATE SET online = true, updated_at = now()`,
        [who.userId, state.x, state.z, state.rotation],
      );
    } catch (err) {
      console.error('[ws] presence error', err.message);
    }

    clients.set(ws, state);
    ws.send(JSON.stringify({ type: 'welcome', self: { ...state } }));

    ws.on('message', async (raw) => {
      let msg;
      try {
        msg = JSON.parse(String(raw));
      } catch {
        return;
      }
      const me = clients.get(ws);
      if (!me) return;

      if (msg.type === 'move') {
        const nx = Number(msg.x);
        const nz = Number(msg.z);
        const rot = Number(msg.rotation) || 0;
        if (!Number.isFinite(nx) || !Number.isFinite(nz)) return;
        // The server owns the position: reject teleports and out-of-bounds jumps.
        const now = Date.now();
        const dt = Math.max((now - (me.lastMoveAt || now - 200)) / 1000, 0.05);
        const dist = Math.hypot(nx - me.x, nz - me.z);
        if (dist > MAX_SPEED * dt + 3) return;
        if (Math.hypot(nx, nz) > 260) return;
        me.x = nx;
        me.z = nz;
        me.rotation = rot;
        me.lastMoveAt = now;

        if (now - me.lastPersist > 5000) {
          me.lastPersist = now;
          pool
            .query('UPDATE player_presence SET x = $2, z = $3, rotation = $4, updated_at = now() WHERE user_id = $1', [
              me.userId,
              me.x,
              me.z,
              me.rotation,
            ])
            .catch(() => {});
        }
        return;
      }

      if (msg.type === 'chat') {
        const body = String(msg.body || '').trim().slice(0, 300);
        const channel = msg.channel === 'global' ? 'global' : 'local';
        if (!body) return;
        try {
          const { rows } = await pool.query(
            `INSERT INTO chat_messages (user_id, city_code, channel, body, x, z)
             VALUES ($1, $2, $3, $4, $5, $6) RETURNING id, created_at`,
            [me.userId, me.cityCode, channel, body, me.x, me.z],
          );
          broadcast({
            type: 'chat',
            id: String(rows[0].id),
            channel,
            body,
            name: me.name,
            username: me.username,
            userId: me.userId,
            x: me.x,
            z: me.z,
            at: rows[0].created_at,
          });
        } catch (err) {
          console.error('[ws] chat error', err.message);
        }
      }
    });

    ws.on('close', () => {
      clients.delete(ws);
      pool
        .query('UPDATE player_presence SET online = false, updated_at = now() WHERE user_id = $1', [who.userId])
        .catch(() => {});
    });
  });

  function broadcast(payload) {
    const data = JSON.stringify(payload);
    for (const ws of clients.keys()) {
      if (ws.readyState === 1) ws.send(data);
    }
  }

  // Position broadcast: one message every TICK_MS with only the players near each client.
  const ticker = setInterval(() => {
    if (clients.size === 0) return;
    const all = [...clients.values()];
    for (const [ws, me] of clients) {
      if (ws.readyState !== 1) continue;
      const near = all
        .filter((p) => p.userId !== me.userId && Math.hypot(p.x - me.x, p.z - me.z) <= NEAR_RADIUS)
        .map((p) => ({ userId: p.userId, name: p.name, username: p.username, x: p.x, z: p.z, rotation: p.rotation }));
      ws.send(JSON.stringify({ type: 'players', players: near, online: all.length }));
    }
  }, TICK_MS);
  ticker.unref?.();

  server.on('close', () => clearInterval(ticker));
  return wss;
}

export function onlineCount() {
  return clients.size;
}
