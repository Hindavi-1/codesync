// Keeps one in-memory SharedDoc per active room and tears it down when idle.
import * as Y from 'yjs';
import * as encoding from 'lib0/encoding';
import * as syncProtocol from 'y-protocols/sync';
import * as awarenessProtocol from 'y-protocols/awareness';
import { MSG_SYNC, MSG_AWARENESS, ORIGIN_LOAD, send } from './protocol.js';
import { loadDocState, queueUpdate, flushRoom, compactRoom, discardRoom } from '../services/persistence.service.js';
import { subscribeRoom, unsubscribeRoom, publishUpdate, publishAwareness, publishRoleChange } from './pubsub.js';

const ORIGIN_REMOTE = 'remote'; // came from another server instance over Redis (do not re-persist or re-publish)

const docs = new Map();     // roomId -> SharedDoc
const loading = new Map();  // roomId -> Promise<SharedDoc> (prevents double load)

export class SharedDoc extends Y.Doc {
  constructor(roomId) {
    super({ gc: true });
    this.roomId = roomId;
    this.conns = new Map(); // ws -> Set<awareness clientIDs controlled by that socket>
    this.rev = 0;           // counts edits since load (used by the auto-snapshot job to skip idle rooms)
    this.awareness = new awarenessProtocol.Awareness(this);
    this.awareness.setLocalState(null); // server itself has no cursor

    // Broadcast presence changes + remember which ids belong to which socket.
    this.awareness.on('update', ({ added, updated, removed }, origin) => {
      const ids = origin && this.conns.get(origin);
      if (ids) {
        added.forEach((id) => ids.add(id));
        removed.forEach((id) => ids.delete(id));
      }
      const encoded = awarenessProtocol.encodeAwarenessUpdate(this.awareness, added.concat(updated, removed));
      if (origin !== ORIGIN_REMOTE) publishAwareness(this.roomId, encoded);
      const enc = encoding.createEncoder();
      encoding.writeVarUint(enc, MSG_AWARENESS);
      encoding.writeVarUint8Array(enc, encoded);
      const buf = encoding.toUint8Array(enc);
      this.conns.forEach((_, ws) => send(ws, buf));
    });

    // Broadcast document updates + persist + replicate across instances.
    this.on('update', (update, origin) => {
      if (origin !== ORIGIN_LOAD && origin !== ORIGIN_REMOTE) {
        this.rev++;
        queueUpdate(this.roomId, update);
        publishUpdate(this.roomId, update);
      }
      const enc = encoding.createEncoder();
      encoding.writeVarUint(enc, MSG_SYNC);
      syncProtocol.writeUpdate(enc, update);
      const buf = encoding.toUint8Array(enc);
      this.conns.forEach((_, ws) => send(ws, buf));
    });
  }
}

/** All docs currently in memory (rooms with at least one connected client). */
export function activeDocs() {
  return [...docs.values()];
}

/** Get the live doc for a room, loading persisted state from MongoDB if needed. */
export function getOrLoadDoc(roomId) {
  const key = String(roomId);
  if (docs.has(key)) return Promise.resolve(docs.get(key));
  if (loading.has(key)) return loading.get(key);

  const p = (async () => {
    const doc = new SharedDoc(key);
    await loadDocState(key, doc, ORIGIN_LOAD);
    await subscribeRoom(key, (msg) => {
      if (msg.kind === 'update') Y.applyUpdate(doc, Buffer.from(msg.data, 'base64'), ORIGIN_REMOTE);
      else if (msg.kind === 'awareness') awarenessProtocol.applyAwarenessUpdate(doc.awareness, Buffer.from(msg.data, 'base64'), ORIGIN_REMOTE);
      else if (msg.kind === 'role') applyRoleChangeLocal(key, msg.userId, msg.role);
    });
    docs.set(key, doc);
    return doc;
  })().finally(() => loading.delete(key));
  loading.set(key, p);
  return p;
}

// WebSocket close codes (4000-4999 are reserved for applications). The client listens for these.
export const CLOSE_ROLE_CHANGED = 4001; // role changed: client should refetch the room and reconnect
export const CLOSE_REMOVED = 4003;      // removed from the room: client must not reconnect
export const CLOSE_ROOM_DELETED = 4004; // room deleted: client must not reconnect

/** Live sockets that belong to `userId` in `roomId` (a user may have several tabs open). */
export function socketsOfUser(roomId, userId) {
  const doc = docs.get(String(roomId));
  if (!doc) return [];
  return [...doc.conns.keys()].filter((ws) => String(ws.userId) === String(userId));
}

/** Disconnect every live socket of a user, e.g. after they were removed from the room. */
export function kickUser(roomId, userId, code = CLOSE_REMOVED, reason = 'Removed from room') {
  const sockets = socketsOfUser(roomId, userId);
  sockets.forEach((ws) => ws.close(code, reason));
  return sockets.length;
}

function applyRoleChangeLocal(roomId, userId, role) {
  if (!role) return kickUser(roomId, userId);
  const sockets = socketsOfUser(roomId, userId);
  sockets.forEach((ws) => {
    ws.role = role;
    ws.close(CLOSE_ROLE_CHANGED, 'Role changed');
  });
  return sockets.length;
}

/**
 * Apply a role change to a user's live sockets (and notify sibling server instances over Redis).
 *  - role === null -> kick (removed from the room)
 *  - otherwise     -> ws.role is updated immediately, then the socket is closed with CLOSE_ROLE_CHANGED.
 */
export function applyRoleChange(roomId, userId, role) {
  publishRoleChange(roomId, userId, role);
  return applyRoleChangeLocal(roomId, userId, role);
}

/** Called when a socket closes: remove its cursors, unload the doc if nobody is left. */
export async function removeConn(doc, ws) {
  const ids = doc.conns.get(ws);
  doc.conns.delete(ws);
  if (ids) awarenessProtocol.removeAwarenessStates(doc.awareness, [...ids], null);
  await releaseIfIdle(doc.roomId);
}

/** Flush + compact + free memory when no clients remain. */
export async function releaseIfIdle(roomId) {
  const doc = docs.get(String(roomId));
  if (!doc || doc.conns.size > 0) return;
  await flushRoom(doc.roomId);
  await compactRoom(doc.roomId, doc);
  if (doc.conns.size === 0) { // re-check: someone may have joined while we awaited
    await unsubscribeRoom(doc.roomId);
    docs.delete(doc.roomId);
    doc.destroy();
  }
}

/**
 * Tear a room down for deletion: disconnect every live socket and drop the in-memory doc
 * WITHOUT flushing it. Removing the doc from the registry first means the sockets' close
 * handlers (removeConn -> releaseIfIdle) find nothing, so a late flush cannot recreate
 * DocUpdate rows after the caller deletes them.
 */
export async function closeRoom(roomId) {
  const key = String(roomId);
  const doc = docs.get(key);
  if (doc) {
    docs.delete(key);
    doc.conns.forEach((_, ws) => ws.close(CLOSE_ROOM_DELETED, 'Room deleted'));
    doc.conns.clear();
    doc.destroy();
    await unsubscribeRoom(key);
  }
  discardRoom(key); // drop buffered edits too, for the same reason
}
