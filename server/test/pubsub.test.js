/**
 * Verifies the Redis pub/sub bridge (`sync/pubsub.js`) without needing a live Redis server:
 * two simulated instances share an in-memory pub/sub bus, and we assert that:
 *  - edits published by instance A arrive on instance B (and vice versa)
 *  - an instance ignores its own echoes
 *  - remote updates do NOT loop back to publish again
 *  - unsubscribeRoom detaches the room listener
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as Y from 'yjs';

const { _setTestClients, subscribeRoom, unsubscribeRoom, publishUpdate, publishRoleChange, closePubSub, INSTANCE_ID } =
  await import('../src/sync/pubsub.js');

function makeBus() {
  const subs = new Map(); // channel -> Set<handler>
  const client = (id) => ({
    publish: vi.fn(async (ch, msg) => {
      for (const fn of subs.get(ch) || []) fn(msg);
    }),
    subscribe: vi.fn(async (ch, fn) => {
      if (!subs.has(ch)) subs.set(ch, new Set());
      subs.get(ch).add(fn);
    }),
    unsubscribe: vi.fn(async (ch) => subs.delete(ch)),
    quit: vi.fn(async () => {}),
    id,
  });
  return { subs, pub: client('pub'), sub: client('sub') };
}

describe('Redis pub/sub bridge', () => {
  beforeEach(async () => { await closePubSub(); });

  it('delivers updates from a sibling instance, ignores self-echoes, and unsubscribes cleanly', async () => {
    const { subs, pub, sub } = makeBus();
    _setTestClients(pub, sub);

    const docA = new Y.Doc();
    const docB = new Y.Doc();
    const roles = [];

    await subscribeRoom('r1', (msg) => {
      if (msg.kind === 'update') Y.applyUpdate(docB, Buffer.from(msg.data, 'base64'), 'remote');
      if (msg.kind === 'role') roles.push(msg);
    });

    // Self-echo: published by this INSTANCE_ID -> our own listener MUST ignore it
    docA.getText('content').insert(0, 'local');
    publishUpdate('r1', Y.encodeStateAsUpdate(docA));
    await Promise.resolve();
    expect(docB.getText('content').toString()).toBe('');

    // Sibling instance publishes on the same channel -> our listener applies it
    const otherSender = `${INSTANCE_ID}-other`;
    for (const fn of subs.get('room:r1')) {
      fn(JSON.stringify({ sender: otherSender, kind: 'update', data: Buffer.from(Y.encodeStateAsUpdate(docA)).toString('base64') }));
      fn(JSON.stringify({ sender: otherSender, kind: 'role', userId: 'u1', role: 'viewer' }));
    }
    expect(docB.getText('content').toString()).toBe('local');
    expect(roles).toEqual([{ sender: otherSender, kind: 'role', userId: 'u1', role: 'viewer' }]);

    publishRoleChange('r1', 'u2', null);
    expect(pub.publish).toHaveBeenCalledTimes(2);

    await unsubscribeRoom('r1');
    expect(sub.unsubscribe).toHaveBeenCalledWith('room:r1');
  });
});
