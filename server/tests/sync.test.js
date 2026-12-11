/**
 * Sync-server test WITHOUT a database or real sockets:
 *  - Mongoose model methods are stubbed with an in-memory array
 *  - sockets are fake objects; clients are real Y.Docs speaking the real y-protocols messages
 *
 * Verifies: edits propagate editor->server->editor, VIEWERS CANNOT WRITE, viewers still receive,
 * and flushed updates can rebuild the document (persistence round-trip).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as Y from 'yjs';
import * as syncProtocol from 'y-protocols/sync';
import * as encoding from 'lib0/encoding';
import * as decoding from 'lib0/decoding';
import { DocUpdate } from '../src/models/DocUpdate.js';
import { getRoomDoc } from '../src/sync/docManager.js';
import { loadDoc } from '../src/services/persistence.service.js';
import { MESSAGE_SYNC, YTEXT_NAME } from '../src/sync/constants.js';

let store = [];
DocUpdate.find = () => ({ sort: () => ({ lean: async () => store }) });
DocUpdate.create = async (row) => (store.push(row), row);
DocUpdate.countDocuments = async () => store.length;
DocUpdate.deleteMany = async () => ({ deletedCount: 0 });

const ROOM = 'a'.repeat(24);

/** A fake browser tab connected to a RoomDoc with a given role. */
function connect(rd, role) {
  const doc = new Y.Doc();
  const ws = { readyState: 1, send: (msg) => receive(msg), close() {}, terminate() {} };
  const toServer = (enc) => rd.handleMessage(ws, encoding.toUint8Array(enc));

  function receive(msg) {
    const dec = decoding.createDecoder(new Uint8Array(msg));
    if (decoding.readVarUint(dec) !== MESSAGE_SYNC) return;
    const reply = encoding.createEncoder();
    encoding.writeVarUint(reply, MESSAGE_SYNC);
    syncProtocol.readSyncMessage(dec, reply, doc, 'remote');
    if (encoding.length(reply) > 1) rd.handleMessage(ws, encoding.toUint8Array(reply));
  }
  doc.on('update', (update, origin) => {
    if (origin === 'remote') return;
    const enc = encoding.createEncoder();
    encoding.writeVarUint(enc, MESSAGE_SYNC);
    syncProtocol.writeUpdate(enc, update);
    toServer(enc);
  });

  rd.addConnection(ws, { userId: role, role });
  const enc = encoding.createEncoder();
  encoding.writeVarUint(enc, MESSAGE_SYNC);
  syncProtocol.writeSyncStep1(enc, doc);
  toServer(enc);
  return { doc, text: () => doc.getText(YTEXT_NAME).toString(), ws };
}

test('editors sync, viewers are read-only, and state persists', async () => {
  store = [];
  const rd = await getRoomDoc(ROOM);
  const alice = connect(rd, 'editor');
  const bob = connect(rd, 'editor');
  const eve = connect(rd, 'viewer');

  alice.doc.getText(YTEXT_NAME).insert(0, 'hello');
  assert.equal(bob.text(), 'hello', 'editor edit reaches other editor');
  assert.equal(eve.text(), 'hello', 'viewer still receives edits');
  assert.equal(rd.doc.getText(YTEXT_NAME).toString(), 'hello', 'server doc updated');

  eve.doc.getText(YTEXT_NAME).insert(5, ' HACKED');
  assert.equal(eve.text(), 'hello HACKED', 'viewer can type locally (client-side only)...');
  assert.equal(rd.doc.getText(YTEXT_NAME).toString(), 'hello', '...but the server ignores it');
  assert.equal(alice.text(), 'hello');
  assert.equal(bob.text(), 'hello');

  bob.doc.getText(YTEXT_NAME).insert(5, ' world');
  assert.equal(alice.text(), 'hello world');

  await rd.flush();
  assert.ok(store.length >= 1, 'updates were persisted');
  const rebuilt = new Y.Doc();
  await loadDoc(ROOM, rebuilt);
  assert.equal(rebuilt.getText(YTEXT_NAME).toString(), 'hello world');

  rd.destroy();
});

test('role downgrade applies to a live connection', async () => {
  store = [];
  const rd = await getRoomDoc('b'.repeat(24));
  const c = connect(rd, 'editor');
  c.doc.getText(YTEXT_NAME).insert(0, 'a');
  assert.equal(rd.doc.getText(YTEXT_NAME).toString(), 'a');

  rd.setUserRole('editor', 'viewer'); // userId is 'editor' in this fake
  c.doc.getText(YTEXT_NAME).insert(1, 'b');
  assert.equal(rd.doc.getText(YTEXT_NAME).toString(), 'a', 'downgraded user can no longer write');
  rd.destroy();
});
