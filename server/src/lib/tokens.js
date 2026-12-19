import { createHash, randomBytes, randomInt } from 'node:crypto';

export function newSessionToken() {
  return randomBytes(32).toString('base64url');
}

export function sha256(value) {
  return createHash('sha256').update(String(value)).digest('hex');
}

/** Human-facing reference ids (never used for authorization). */
export function ref(prefix) {
  return `${prefix}-${Date.now().toString(36).toUpperCase()}${randomInt(1000, 9999)}`;
}

export function accountNumber() {
  return `KD${randomInt(10000000, 99999999)}${randomInt(1000, 9999)}`;
}
