/**
 * Sync latency benchmark against a real MongoDB + the real server + N stock WebsocketProvider clients.
 * Spawns 12 concurrent editors in one room, sends tagged keystrokes across several bursts, and measures
 * the wall-clock time from insert() on the writer until the tagged token lands in every peer's Y.Text.
 *
 * Run: npm run benchmark   (writes nothing to disk; prints a markdown summary you can paste into docs/benchmarks.md)
 */
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import net from 'node:net';
import * as Y from 'yjs';
import WebSocket from 'ws';
import { WebsocketProvider } from 'y-websocket';

const SERVER_DIR = join(dirname(fileURLToPath(import.meta.url)), '..');
const API_PORT = 4020;
const MONGO_PORT = 27020;
const API = `http://127.0.0.1:${API_PORT}/api`;
const WS = `ws://127.0.0.1:${API_PORT}/ws`;
const EDITORS = Number(process.env.EDITORS || 12);
const EDITS_PER_EDITOR = Number(process.env.EDITS || 15);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function until(fn, what, ms = 15000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    try { const v = await fn(); if (v) return v; } catch { /* retry */ }
    await sleep(30);
  }
  throw new Error(`Timed out waiting for: ${what}`);
}

const pct = (sorted, p) => sorted[Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * p))];

async function main() {
  const dbDir = mkdtempSync(join(tmpdir(), 'collab-bench-'));
  const procs = [];
  const clients = [];
  const spawnProc = (cmd, args, opts) => { const p = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'], ...opts }); procs.push(p); return p; };

  try {
    spawnProc('mongod', ['--dbpath', dbDir, '--port', String(MONGO_PORT), '--bind_ip', '127.0.0.1']);
    await until(() => new Promise((r) => { const s = net.connect(MONGO_PORT, '127.0.0.1'); s.on('connect', () => { s.destroy(); r(true); }); s.on('error', () => r(false)); }), 'mongod up', 60000);

    const srv = spawnProc(process.execPath, ['src/index.js'], {
      cwd: SERVER_DIR,
      env: { ...process.env, PORT: String(API_PORT), JWT_SECRET: 'bench-secret', MONGO_URI: `mongodb://127.0.0.1:${MONGO_PORT}/collab_bench`, AUTO_SNAPSHOT_MINUTES: '0' },
    });
    srv.stderr.on('data', (d) => process.stderr.write(`[server] ${d}`));
    await until(async () => (await fetch(`${API}/health`)).ok, 'server up', 60000);

    const req = async (path, body, token) => (await fetch(API + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(body),
    })).json();

    const stamp = Date.now();
    const owner = await req('/auth/register', { name: 'owner', email: `o${stamp}@b.dev`, password: 'secret123' });
    const { room } = await req('/rooms', { title: 'bench', language: 'javascript' }, owner.token);
    await fetch(`${API}/rooms/${room.id}/share`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner.token}` },
      body: JSON.stringify({ shareRole: 'editor' }),
    });

    for (let i = 0; i < EDITORS; i++) {
      const u = i === 0 ? owner : await req('/auth/register', { name: `e${i}`, email: `e${i}-${stamp}@b.dev`, password: 'secret123' });
      if (i > 0) await req('/rooms/join', { shareToken: room.shareToken }, u.token);
      const doc = new Y.Doc();
      const wsWithAuth = (url) => new WebSocket(url, ['bearer', u.token]);
      const provider = new WebsocketProvider(WS, room.id, doc, { WebSocketPolyfill: wsWithAuth, disableBc: true });
      clients.push({ id: i, doc, provider, text: doc.getText('content') });
    }
    await until(() => clients.every((c) => c.provider.synced), 'all editors synced', 20000);

    // Watch every client for tagged markers `[e:r]` and record arrival time.
    const sentAt = new Map();
    const latencies = [];
    const expected = EDITORS * EDITS_PER_EDITOR * (EDITORS - 1);
    for (const c of clients) {
      const seen = new Set();
      c.text.observe((ev) => {
        for (const d of ev.delta) {
          if (typeof d.insert !== 'string') continue;
          for (const m of d.insert.matchAll(/<(\d+:\d+)>/g)) {
            const tag = m[1];
            if (seen.has(tag)) continue;
            seen.add(tag);
            const t0 = sentAt.get(tag);
            if (t0 !== undefined && !tag.startsWith(`${c.id}:`)) latencies.push(performance.now() - t0);
          }
        }
      });
    }

    const tStart = performance.now();
    for (let round = 0; round < EDITS_PER_EDITOR; round++) {
      for (const c of clients) {
        const tag = `${c.id}:${round}`;
        sentAt.set(tag, performance.now());
        c.text.insert(c.text.length, `<${tag}>`);
      }
      await sleep(30); // ~33 edits/sec per round across all editors (~400 ops/sec total burst)
    }

    await until(() => latencies.length >= expected, `all ${expected} fan-out deliveries (got ${latencies.length})`, 20000);
    const totalMs = performance.now() - tStart;

    // Confirm full convergence across all replicas.
    const first = clients[0].text.toString();
    const converged = clients.every((c) => c.text.toString() === first);

    latencies.sort((a, b) => a - b);
    console.log(JSON.stringify({
      editors: EDITORS,
      editsPerEditor: EDITS_PER_EDITOR,
      totalWrites: EDITORS * EDITS_PER_EDITOR,
      fanoutDeliveries: latencies.length,
      converged,
      totalMs: Math.round(totalMs),
      p50Ms: Number(pct(latencies, 0.5).toFixed(2)),
      p95Ms: Number(pct(latencies, 0.95).toFixed(2)),
      p99Ms: Number(pct(latencies, 0.99).toFixed(2)),
      maxMs: Number(latencies[latencies.length - 1].toFixed(2)),
    }, null, 2));
  } finally {
    clients.forEach((c) => { try { c.provider.destroy(); } catch { /* ignore */ } });
    procs.reverse().forEach((p) => p.kill());
    await sleep(400);
    try { rmSync(dbDir, { recursive: true, force: true }); } catch { /* ignore */ }
  }
}

main().then(() => process.exit(0), (err) => { console.error(err); process.exit(1); });
