/**
 * Sync-server test WITHOUT a database or real sockets:
 *  - persistence.service is mocked (no MongoDB)
 *  - sockets are fake objects; clients are real Y.Docs speaking real y-protocols messages
 *
 * Verifies: editor edits reach the server doc and other sockets, VIEWER WRITES ARE DROPPED (viewers still
 * receive), and applyRoleChange/kickUser downgrade or close live sockets.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as Y from 'yjs';
import * as syncProtocol from 'y-protocols/sync';
import * as encoding from 'lib0/encoding';
import * as decoding from 'lib0/decoding';

vi.mock('../src/services/persistence.service.js', () => ({
  loadDocState: vi.fn(async () => {}),
  queueUpdate: vi.fn(),
  flushRoom: vi.fn(async () => {}),
  compactRoom: vi.fn(async () => {}),
  discardRoom: vi.fn(),
}));

const { getOrLoadDoc, applyRoleChange, kickUser, socketsOfUser, CLOSE_ROLE_CHANGED, CLOSE_REMOVED, releaseIfIdle } = await import('../src/sync/docManager.js');
const { handleMessage, MSG_SYNC } = await import('../src/sync/protocol.js');
const { YTEXT_KEY } = await import('../src/config/constants.js');

let roomCounter = 0;
const newRoomId = () => String(++roomCounter).padStart(24, '0');

/** A fake browser tab attached to a SharedDoc with a given role. */
function connect(doc, userId, role) {
  const clientDoc = new Y.Doc();
  const ws = {
    readyState: 1, userId, role,
    close: vi.fn(function (code) { this.closedWith = code; this.readyState = 3; }),
    send: (msg) => receive(msg),
  };
  doc.conns.set(ws, new Set());

  function receive(msg) {
    const dec = decoding.createDecoder(new Uint8Array(msg));
    if (decoding.readVarUint(dec) !== MSG_SYNC) return;
    const reply = encoding.createEncoder();
    encoding.writeVarUint(reply, MSG_SYNC);
    syncProtocol.readSyncMessage(dec, reply, clientDoc, 'remote');
    if (encoding.length(reply) > 1) handleMessage(ws, doc, encoding.toUint8Array(reply));
  }
  clientDoc.on('update', (update, origin) => {
    if (origin === 'remote') return;
    const enc = encoding.createEncoder();
    encoding.writeVarUint(enc, MSG_SYNC);
    syncProtocol.writeUpdate(enc, update);
    handleMessage(ws, doc, encoding.toUint8Array(enc));
  });
  // initial handshake: client sends step1 like y-websocket does
  const enc = encoding.createEncoder();
  encoding.writeVarUint(enc, MSG_SYNC);
  syncProtocol.writeSyncStep1(enc, clientDoc);
  handleMessage(ws, doc, encoding.toUint8Array(enc));

  return { ws, text: clientDoc.getText(YTEXT_KEY), value: () => clientDoc.getText(YTEXT_KEY).toString() };
}

describe('sync server', () => {
  let doc;
  let roomId;
  beforeEach(async () => {
    roomId = newRoomId();
    doc = await getOrLoadDoc(roomId);
  });

  it('editor edits reach the server doc and other editors; viewers still receive', () => {
    const alice = connect(doc, 'alice', 'editor');
    const bob = connect(doc, 'bob', 'editor');
    const eve = connect(doc, 'eve', 'viewer');

    alice.text.insert(0, 'hello');
    expect(doc.getText(YTEXT_KEY).toString()).toBe('hello');
    expect(bob.value()).toBe('hello');
    expect(eve.value()).toBe('hello');
  });

  it('viewer writes are dropped by the server', () => {
    const alice = connect(doc, 'alice', 'editor');
    const eve = connect(doc, 'eve', 'viewer');
    alice.text.insert(0, 'hello');

    eve.text.insert(5, ' HACKED'); // a modified client sends the update anyway
    expect(eve.value()).toBe('hello HACKED'); // local only...
    expect(doc.getText(YTEXT_KEY).toString()).toBe('hello'); // ...the server ignored it
    expect(alice.value()).toBe('hello');
  });

  it('applyRoleChange downgrades a live socket immediately (before it even closes) and closes it with 4001', () => {
    const c = connect(doc, 'u1', 'editor');
    c.text.insert(0, 'a');
    expect(doc.getText(YTEXT_KEY).toString()).toBe('a');

    expect(applyRoleChange(roomId, 'u1', 'viewer')).toBe(1);
    expect(c.ws.role).toBe('viewer');
    expect(c.ws.close).toHaveBeenCalledWith(CLOSE_ROLE_CHANGED, expect.any(String));

    c.text.insert(1, 'b'); // a still-open socket cannot write any more
    expect(doc.getText(YTEXT_KEY).toString()).toBe('a');
  });

  it('applyRoleChange(null) / kickUser closes only that user\'s sockets (all tabs) with 4003', () => {
    const t1 = connect(doc, 'u1', 'editor');
    const t2 = connect(doc, 'u1', 'editor');
    const other = connect(doc, 'u2', 'editor');

    expect(socketsOfUser(roomId, 'u1')).toHaveLength(2);
    expect(applyRoleChange(roomId, 'u1', null)).toBe(2);
    expect(t1.ws.closedWith).toBe(CLOSE_REMOVED);
    expect(t2.ws.closedWith).toBe(CLOSE_REMOVED);
    expect(other.ws.close).not.toHaveBeenCalled();
    expect(kickUser(roomId, 'nobody')).toBe(0);
  });

  it('doc is unloaded when the last socket leaves', async () => {
    const c = connect(doc, 'u1', 'editor');
    doc.conns.delete(c.ws);
    await releaseIfIdle(roomId);
    expect(socketsOfUser(roomId, 'u1')).toHaveLength(0);
    const again = await getOrLoadDoc(roomId);
    expect(again).not.toBe(doc); // a fresh SharedDoc was created
  });
});
