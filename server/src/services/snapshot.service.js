// Automatic version snapshots: every AUTO_SNAPSHOT_MINUTES, each ACTIVE room (a Y.Doc is in memory because
// someone is connected) that changed since its last snapshot gets a Version with kind 'auto'.
// Only the newest MAX_AUTO_SNAPSHOTS auto versions per room are kept; manual versions are never pruned.
import * as Y from 'yjs';
import { Version } from '../models/Version.js';
import { activeDocs } from '../sync/docManager.js';
import { env } from '../config/env.js';
import { MAX_AUTO_SNAPSHOTS } from '../config/constants.js';

const lastSnapshotRev = new WeakMap(); // SharedDoc -> doc.rev at the last auto snapshot
let timer = null;

/** Snapshot one live doc if it changed since last time. Returns the new Version or null. */
export async function snapshotIfChanged(doc) {
  const rev = doc.rev;
  if (rev === (lastSnapshotRev.get(doc) ?? 0)) return null; // nothing new since last snapshot (or since load)
  lastSnapshotRev.set(doc, rev);
  const stamp = new Date().toISOString().slice(0, 16).replace('T', ' ');
  const version = await Version.create({
    roomId: doc.roomId,
    snapshot: Buffer.from(Y.encodeStateAsUpdate(doc)),
    label: `Auto-snapshot ${stamp}`,
    kind: 'auto',
  });
  await pruneAutoSnapshots(doc.roomId);
  return version;
}

/** Keep only the newest MAX_AUTO_SNAPSHOTS auto versions of a room. */
export async function pruneAutoSnapshots(roomId, keep = MAX_AUTO_SNAPSHOTS) {
  const old = await Version.find({ roomId, kind: 'auto' }).sort({ createdAt: -1 }).skip(keep).select('_id').lean();
  if (old.length) await Version.deleteMany({ _id: { $in: old.map((v) => v._id) } });
}

/** One pass over all active rooms (exported for tests). */
export async function runAutoSnapshots() {
  for (const doc of activeDocs()) {
    try { await snapshotIfChanged(doc); } catch (err) { console.error('[snapshot]', doc.roomId, err.message); }
  }
}

export function startAutoSnapshots(minutes = env.autoSnapshotMinutes) {
  if (timer || !(minutes > 0)) return;
  timer = setInterval(runAutoSnapshots, minutes * 60 * 1000);
  timer.unref(); // never keep the process alive just for this
  console.log(`[snapshot] auto-snapshot every ${minutes} min while a room is active`);
}

export function stopAutoSnapshots() {
  clearInterval(timer);
  timer = null;
}
