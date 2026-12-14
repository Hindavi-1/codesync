// Optional Redis pub/sub bridge so multiple server instances stay in sync for any active room.
// When REDIS_URL is empty, everything is a no-op (single-instance mode).
//
// Channel per room: `room:<roomId>`, payload: JSON { sender, kind, ... }
//   kind = 'update'    -> { data: base64 }     (Yjs document update)
//   kind = 'awareness' -> { data: base64 }     (Yjs awareness update)
//   kind = 'role'      -> { userId, role }     (role change or null = kick)
import crypto from 'crypto';
import { createClient } from 'redis';
import { env } from '../config/env.js';

export const INSTANCE_ID = crypto.randomBytes(6).toString('hex');
const CHANNEL = (roomId) => `room:${roomId}`;

let pub = null;
let sub = null;
const listeners = new Map(); // roomId -> (msg) => void

export async function initPubSub(url = env.redisUrl) {
  if (!url || pub) return;
  pub = createClient({ url });
  sub = pub.duplicate();
  pub.on('error', (e) => console.error('[redis:pub]', e.message));
  sub.on('error', (e) => console.error('[redis:sub]', e.message));
  await Promise.all([pub.connect(), sub.connect()]);
  console.log('[redis] pub/sub connected');
}

export async function closePubSub() {
  listeners.clear();
  await Promise.all([pub?.quit().catch(() => {}), sub?.quit().catch(() => {})]);
  pub = null;
  sub = null;
}

/** Subscribe to remote messages for one room. Safe to call when Redis is disabled. */
export async function subscribeRoom(roomId, onMessage) {
  const key = String(roomId);
  listeners.set(key, onMessage);
  if (!sub) return;
  await sub.subscribe(CHANNEL(key), (raw) => {
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }
    if (msg.sender === INSTANCE_ID) return; // ignore our own echo
    listeners.get(key)?.(msg);
  });
}

export async function unsubscribeRoom(roomId) {
  const key = String(roomId);
  listeners.delete(key);
  if (sub) await sub.unsubscribe(CHANNEL(key)).catch(() => {});
}

export function publishRoom(roomId, payload) {
  if (!pub) return;
  pub.publish(CHANNEL(roomId), JSON.stringify({ sender: INSTANCE_ID, ...payload }))
    .catch((e) => console.error('[redis:publish]', e.message));
}

export const publishUpdate = (roomId, u8) => publishRoom(roomId, { kind: 'update', data: Buffer.from(u8).toString('base64') });
export const publishAwareness = (roomId, u8) => publishRoom(roomId, { kind: 'awareness', data: Buffer.from(u8).toString('base64') });
export const publishRoleChange = (roomId, userId, role) => publishRoom(roomId, { kind: 'role', userId: String(userId), role });

/** Test hook: inject an in-memory pub/sub pair (without a real Redis server). */
export function _setTestClients(mockPub, mockSub) {
  pub = mockPub;
  sub = mockSub;
}
