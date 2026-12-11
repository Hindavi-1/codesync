/**
 * CRDT convergence test: N simulated clients make random concurrent edits while
 * "offline" from each other, then exchange updates in random order.
 * All replicas must end with identical text. No database or network required.
 *
 * Run: npm test
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as Y from 'yjs';

const rand = (n) => Math.floor(Math.random() * n);

test('replicas converge after random concurrent edits', () => {
  const CLIENTS = 6;
  const ROUNDS = 20;
  const docs = Array.from({ length: CLIENTS }, () => new Y.Doc());

  for (let round = 0; round < ROUNDS; round++) {
    // every client edits locally without syncing
    for (const doc of docs) {
      const t = doc.getText('codemirror');
      for (let i = 0; i < 5; i++) {
        if (t.length > 0 && Math.random() < 0.3) t.delete(rand(t.length), 1 + rand(Math.min(3, t.length)));
        else t.insert(rand(t.length + 1), String.fromCharCode(97 + rand(26)));
      }
    }
    // then everyone sends their state to everyone else, in shuffled order
    const order = [...docs.keys()].sort(() => Math.random() - 0.5);
    for (const i of order) {
      const update = Y.encodeStateAsUpdate(docs[i]);
      for (const j of order) if (i !== j) Y.applyUpdate(docs[j], update);
    }
  }

  const texts = docs.map((d) => d.getText('codemirror').toString());
  for (const t of texts) assert.equal(t, texts[0]);
  assert.ok(texts[0].length > 0);
});

test('mergeUpdates + compaction state reproduce the same document', () => {
  const a = new Y.Doc();
  const updates = [];
  a.on('update', (u) => updates.push(u));
  const t = a.getText('codemirror');
  t.insert(0, 'hello');
  t.insert(5, ' world');
  t.delete(0, 1);

  const fromMerged = new Y.Doc();
  Y.applyUpdate(fromMerged, Y.mergeUpdates(updates));
  const fromState = new Y.Doc();
  Y.applyUpdate(fromState, Y.encodeStateAsUpdate(a));

  assert.equal(fromMerged.getText('codemirror').toString(), 'ello world');
  assert.equal(fromState.getText('codemirror').toString(), 'ello world');
});
