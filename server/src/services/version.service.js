import * as Y from 'yjs';
import { Version } from '../models/Version.js';
import { HttpError } from '../utils/httpError.js';
import { withRoomDoc } from '../sync/docManager.js';
import { YTEXT_NAME } from '../sync/constants.js';

export const listVersions = (roomId) =>
  Version.find({ roomId }, 'label kind createdAt createdBy').sort({ createdAt: -1 }).limit(100).lean();

export async function getVersion(roomId, versionId) {
  const v = await Version.findOne({ _id: versionId, roomId }, 'label kind text createdAt').lean();
  if (!v) throw new HttpError(404, 'Version not found');
  return v;
}

export async function createVersion(roomId, userId, { label = '', kind = 'manual' } = {}) {
  return withRoomDoc(roomId, async (rd) => {
    const snapshot = Buffer.from(Y.encodeStateAsUpdate(rd.doc));
    const text = rd.doc.getText(YTEXT_NAME).toString();
    const v = await Version.create({ roomId, label, kind, snapshot, text, createdBy: userId });
    return { id: String(v._id), label: v.label, kind: v.kind, createdAt: v.createdAt };
  });
}

/**
 * Restore = apply a NEW change that makes the text equal the old snapshot.
 * History is never rewritten, and every connected client sees it live.
 * A 'restore-point' of the current state is saved first so the restore is undoable.
 */
export async function restoreVersion(roomId, versionId, userId) {
  const v = await Version.findOne({ _id: versionId, roomId }).lean();
  if (!v) throw new HttpError(404, 'Version not found');
  await createVersion(roomId, userId, { label: 'Before restore', kind: 'restore-point' });
  await withRoomDoc(roomId, async (rd) => rd.replaceText(v.text));
  return { restored: String(v._id) };
}
