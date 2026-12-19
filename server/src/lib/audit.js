import { pool } from '../db/pool.js';

/**
 * Append-only audit trail. Every privileged or money/property action writes a
 * row here inside the same transaction as the action itself, so the record can
 * never disagree with the state.
 */
export async function audit(client, { actorId = null, action, entityType = null, entityId = null, metadata = null, ip = null }) {
  const runner = client || pool;
  await runner.query(
    `INSERT INTO audit_log (actor_user_id, action, entity_type, entity_id, metadata, ip)
     VALUES ($1, $2, $3, $4, $5::jsonb, $6)`,
    [actorId, action, entityType, entityId, metadata ? JSON.stringify(metadata) : null, ip],
  );
}
