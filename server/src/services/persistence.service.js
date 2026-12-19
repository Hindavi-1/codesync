// Persistence of Yjs documents in MongoDB.
//
// Strategy: every Y.Doc 'update' event is buffered per room and written as ONE
// merged row after PERSIST_DEBOUNCE_MS (so we don't write per keystroke).
// Rows are compacted into a single full-state row once they exceed COMPACT_THRESHOLD.
import * as Y from 'yjs';
import { DocUpdate } from '../models/DocUpdate.js';
import { COMPACT_THRESHOLD, PERSIST_DEBOUNCE_MS } from '../config/constants.js';

const pending = new Map(); // roomId -> { updates: Uint8Array[], timer }

/** Replay all stored updates into `ydoc`. Call with transaction origin so we don't re-save. */
export async function loadDocState(roomId, ydoc, origin) {
  const rows = await DocUpdate.find({ roomId }).sort({ createdAt: 1, _id: 1 }).lean();
  ydoc.transact(() => {
    for (const r of rows) Y.applyUpdate(ydoc, new Uint8Array(r.update.buffer ?? r.update), origin);
  }, origin);
}

/** Buffer an update; it is flushed after a short debounce. */
export function queueUpdate(roomId, update) {
  let entry = pending.get(roomId);
  if (!entry) {
    entry = { updates: [], timer: null };
    pending.set(roomId, entry);
  }
  entry.updates.push(update);
  if (!entry.timer) {
    entry.timer = setTimeout(() => flushRoom(roomId).catch(console.error), PERSIST_DEBOUNCE_MS);
  }
}

/** Write buffered updates now (also called on room close / shutdown). */
export async function flushRoom(roomId) {
  const entry = pending.get(roomId);
  if (!entry || entry.updates.length === 0) return;
  clearTimeout(entry.timer);
  pending.delete(roomId);
  const merged = Y.mergeUpdates(entry.updates);
  await DocUpdate.create({ roomId, update: Buffer.from(merged) });
}

export async function flushAll() {
  await Promise.all([...pending.keys()].map(flushRoom));
}

/** Drop buffered (not yet written) updates for a room without writing them.
 *  Used when a room is deleted: a later flush would otherwise recreate orphan DocUpdate rows. */
export function discardRoom(roomId) {
  const entry = pending.get(String(roomId));
  if (!entry) return;
  clearTimeout(entry.timer);
  pending.delete(String(roomId));
}

/** Replace many small rows with one full-state row (keeps the collection bounded). */
export async function compactRoom(roomId, ydoc) {
  const count = await DocUpdate.countDocuments({ roomId });
  if (count < COMPACT_THRESHOLD) return;
  const full = await DocUpdate.create({ roomId, update: Buffer.from(Y.encodeStateAsUpdate(ydoc)) });
  // Insert first, delete after: a crash in between only leaves harmless duplicates.
  await DocUpdate.deleteMany({ roomId, _id: { $ne: full._id }, createdAt: { $lte: full.createdAt } });
}
