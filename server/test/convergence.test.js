/**
 * CRDT convergence test: N simulated replicas make random concurrent edits while "offline" from each
 * other, then exchange their updates in shuffled order (with duplicates and re-ordering).
 * All replicas must end with identical text. No database or network required.
 *
 * A seeded PRNG makes every run reproducible: if a seed ever fails, re-run with that seed.
 */
import { describe, it, expect } from 'vitest';
import * as Y from 'yjs';
import { YTEXT_KEY } from '../src/config/constants.js';

/** mulberry32: tiny deterministic PRNG. */
function prng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const shuffle = (arr, rnd) => {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

const textOf = (doc) => doc.getText(YTEXT_KEY).toString();

/** Random insert / delete on one replica. */
function randomEdit(doc, rnd) {
  const t = doc.getText(YTEXT_KEY);
  if (t.length > 0 && rnd() < 0.3) {
    const len = 1 + Math.floor(rnd() * Math.min(3, t.length));
    t.delete(Math.floor(rnd() * (t.length - len + 1)), len);
  } else {
    const chars = Array.from({ length: 1 + Math.floor(rnd() * 3) }, () => String.fromCharCode(97 + Math.floor(rnd() * 26))).join('');
    t.insert(Math.floor(rnd() * (t.length + 1)), chars);
  }
}

function makeReplicas(n) {
  return Array.from({ length: n }, (_, i) => {
    const doc = new Y.Doc();
    doc.clientID = i + 1; // fixed ids keep runs reproducible
    const outbox = [];
    doc.on('update', (u, origin) => { if (origin !== 'remote') outbox.push(u); });
    return { doc, outbox };
  });
}

describe('CRDT convergence', () => {
  for (const seed of [1, 2, 3, 42, 1337]) {
    it(`replicas converge after random concurrent edits, shuffled + duplicated delivery (seed ${seed})`, () => {
      const rnd = prng(seed);
      const replicas = makeReplicas(6);

      for (let round = 0; round < 15; round++) {
        // 1. everyone edits locally without syncing
        for (const r of replicas) for (let i = 0; i < 5; i++) randomEdit(r.doc, rnd);

        // 2. every update is delivered to every other replica in a random global order, some twice
        const deliveries = [];
        replicas.forEach((from, fi) => from.outbox.splice(0).forEach((u) => replicas.forEach((_, ti) => ti !== fi && deliveries.push([ti, u]))));
        for (const [to, u] of shuffle(deliveries, rnd)) {
          Y.applyUpdate(replicas[to].doc, u, 'remote');
          if (rnd() < 0.1) Y.applyUpdate(replicas[to].doc, u, 'remote'); // duplicate delivery must be idempotent
        }
      }

      const texts = replicas.map((r) => textOf(r.doc));
      for (const t of texts) expect(t).toBe(texts[0]);
      expect(texts[0].length).toBeGreaterThan(0);

      // identical state, not just identical text
      const svs = replicas.map((r) => Buffer.from(Y.encodeStateVector(r.doc)).toString('hex'));
      for (const sv of svs) expect(sv).toBe(svs[0]);
    });
  }

  it('converges when replicas keep editing while only SOME updates have arrived (partial sync, then full sync)', () => {
    const rnd = prng(7);
    const replicas = makeReplicas(4);
    for (let round = 0; round < 30; round++) {
      for (const r of replicas) randomEdit(r.doc, rnd);
      // random pair syncs full state (like a flaky network); others stay behind
      const [a, b] = shuffle([0, 1, 2, 3], rnd);
      Y.applyUpdate(replicas[b].doc, Y.encodeStateAsUpdate(replicas[a].doc), 'remote');
    }
    // final: everyone gets everyone's full state
    for (const from of replicas) for (const to of replicas) if (from !== to) Y.applyUpdate(to.doc, Y.encodeStateAsUpdate(from.doc), 'remote');
    const texts = replicas.map((r) => textOf(r.doc));
    for (const t of texts) expect(t).toBe(texts[0]);
  });

  it('out-of-order updates are buffered by Yjs until their dependencies arrive', () => {
    const a = new Y.Doc();
    const updates = [];
    a.on('update', (u) => updates.push(u));
    const t = a.getText(YTEXT_KEY);
    t.insert(0, 'abc');
    t.insert(3, 'def');
    t.delete(1, 2);

    const b = new Y.Doc();
    for (const u of [...updates].reverse()) Y.applyUpdate(b, u);
    expect(textOf(b)).toBe(textOf(a));
  });

  it('mergeUpdates (persistence compaction) and full-state encoding rebuild the same document', () => {
    const a = new Y.Doc();
    const updates = [];
    a.on('update', (u) => updates.push(u));
    const t = a.getText(YTEXT_KEY);
    t.insert(0, 'hello');
    t.insert(5, ' world');
    t.delete(0, 1);

    const fromMerged = new Y.Doc();
    Y.applyUpdate(fromMerged, Y.mergeUpdates(updates));
    const fromState = new Y.Doc();
    Y.applyUpdate(fromState, Y.encodeStateAsUpdate(a));

    expect(textOf(fromMerged)).toBe('ello world');
    expect(textOf(fromState)).toBe('ello world');
  });
});
