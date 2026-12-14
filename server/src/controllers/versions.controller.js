import * as Y from 'yjs';
import { Version } from '../models/Version.js';
import { getOrLoadDoc, releaseIfIdle } from '../sync/docManager.js';
import { textKeyFor } from '../config/constants.js';

const toU8 = (buf) => new Uint8Array(buf.buffer ? buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) : buf);
// A snapshot stores the whole Y.Doc, so we read the requested file's text out of it.
const textOf = (snapshot, fileId) => {
  const d = new Y.Doc();
  Y.applyUpdate(d, toU8(snapshot));
  return d.getText(textKeyFor(fileId)).toString();
};

export async function listVersions(req, res) {
  const versions = await Version.find({ roomId: req.room._id }).select('-snapshot').sort({ createdAt: -1 }).limit(100);
  res.json({ versions });
}

// POST body: { label }  – snapshots the CURRENT live document
export async function createVersion(req, res) {
  const doc = await getOrLoadDoc(req.room._id);
  const snapshot = Buffer.from(Y.encodeStateAsUpdate(doc));
  await releaseIfIdle(req.room._id);
  const v = await Version.create({
    roomId: req.room._id,
    snapshot,
    label: req.body?.label || 'Snapshot',
    createdBy: req.userId,
  });
  res.status(201).json({ version: { _id: v._id, label: v.label, createdAt: v.createdAt } });
}

export async function previewVersion(req, res) {
  const v = await Version.findOne({ _id: req.params.versionId, roomId: req.room._id });
  if (!v) return res.status(404).json({ error: 'Version not found' });
  res.json({ text: textOf(v.snapshot, req.query.fileId) });
}

// Restore = apply a NEW change to the live doc (history is never rewritten),
// so connected clients see it instantly and it is persisted like any edit.
export async function restoreVersion(req, res) {
  const v = await Version.findOne({ _id: req.params.versionId, roomId: req.room._id });
  if (!v) return res.status(404).json({ error: 'Version not found' });
  const text = textOf(v.snapshot, req.body?.fileId);
  const doc = await getOrLoadDoc(req.room._id);
  doc.transact(() => {
    const yt = doc.getText(textKeyFor(req.body?.fileId));
    yt.delete(0, yt.length);
    yt.insert(0, text);
  }, 'restore');
  await releaseIfIdle(req.room._id);
  res.json({ ok: true });
}
