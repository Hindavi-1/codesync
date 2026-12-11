// Keeps one in-memory SharedDoc per active room and tears it down when idle.
import * as Y from 'yjs';
import * as encoding from 'lib0/encoding';
import * as syncProtocol from 'y-protocols/sync';
import * as awarenessProtocol from 'y-protocols/awareness';
import { MSG_SYNC, MSG_AWARENESS, ORIGIN_LOAD, send } from './protocol.js';
import { loadDocState, queueUpdate, flushRoom, compactRoom } from '../services/persistence.service.js';

const docs = new Map();     // roomId -> SharedDoc
const loading = new Map();  // roomId -> Promise<SharedDoc> (prevents double load)

export class SharedDoc extends Y.Doc {
  constructor(roomId) {
    super({ gc: true });
    this.roomId = roomId;
    this.conns = new Map(); // ws -> Set<awareness clientIDs controlled by that socket>
    this.awareness = new awarenessProtocol.Awareness(this);
    this.awareness.setLocalState(null); // server itself has no cursor

    // Broadcast presence changes + remember which ids belong to which socket.
    this.awareness.on('update', ({ added, updated, removed }, origin) => {
      const ids = origin && this.conns.get(origin);
      if (ids) {
        added.forEach((id) => ids.add(id));
        removed.forEach((id) => ids.delete(id));
      }
      const enc = encoding.createEncoder();
      encoding.writeVarUint(enc, MSG_AWARENESS);
      encoding.writeVarUint8Array(
        enc,
        awarenessProtocol.encodeAwarenessUpdate(this.awareness, added.concat(updated, removed))
      );
      const buf = encoding.toUint8Array(enc);
      this.conns.forEach((_, ws) => send(ws, buf));
    });

    // Broadcast document updates + persist them.
    this.on('update', (update, origin) => {
      if (origin !== ORIGIN_LOAD) queueUpdate(this.roomId, update);
      const enc = encoding.createEncoder();
      encoding.writeVarUint(enc, MSG_SYNC);
      syncProtocol.writeUpdate(enc, update);
      const buf = encoding.toUint8Array(enc);
      this.conns.forEach((_, ws) => send(ws, buf));
    });
  }
}

/** Get the live doc for a room, loading persisted state from MongoDB if needed. */
export function getOrLoadDoc(roomId) {
  const key = String(roomId);
  if (docs.has(key)) return Promise.resolve(docs.get(key));
  if (loading.has(key)) return loading.get(key);

  const p = (async () => {
    const doc = new SharedDoc(key);
    await loadDocState(key, doc, ORIGIN_LOAD);
    docs.set(key, doc);
    return doc;
  })().finally(() => loading.delete(key));
  loading.set(key, p);
  return p;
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
    docs.delete(doc.roomId);
    doc.destroy();
  }
}
