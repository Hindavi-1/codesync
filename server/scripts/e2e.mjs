/**
 * End-to-end check against a REAL MongoDB + the REAL server, using the STOCK y-websocket client
 * (the same one the browser uses). Starts a throw-away mongod and server, then verifies:
 *   - live typing + awareness (cursor/presence) between several clients
 *   - invite link default role = viewer; a viewer (even a modified client) cannot write
 *   - owner changes a member's role  -> live socket closed (4001) + new role enforced
 *   - owner removes a member         -> live socket closed (4003) + REST access gone
 *   - persistence: a new client sees the text after everyone left
 *
 * Needs `mongod` on PATH.   Run: npm run e2e
 */
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import net from 'node:net';
import http from 'node:http';
import * as Y from 'yjs';
import WebSocket from 'ws';
import { WebsocketProvider } from 'y-websocket';

const SERVER_DIR = join(dirname(fileURLToPath(import.meta.url)), '..');
const API_PORT = 4010;
const MONGO_PORT = 27019;
const MOCK_LLM_PORT = 4011;
const API = `http://127.0.0.1:${API_PORT}/api`;
const WS = `ws://127.0.0.1:${API_PORT}/ws`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function until(fn, what, ms = 5000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    try { const v = await fn(); if (v) return v; } catch { /* retry */ }
    await sleep(50);
  }
  throw new Error(`Timed out waiting for: ${what}`);
}

async function api(path, { method = 'GET', body, token } = {}) {
  const res = await fetch(API + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = res.status === 204 ? null : await res.json().catch(() => ({}));
  return { status: res.status, data };
}

/** A "browser tab": stock WebsocketProvider + its own Y.Doc. */
function openClient(roomId, user, token) {
  const doc = new Y.Doc();
  // disableBc: all test clients live in ONE process; without this y-websocket would sync them through
  // BroadcastChannel and bypass the server, hiding exactly what we want to test.
  // Auth via WebSocket subprotocol (same as the browser client): `new WebSocket(url, ['bearer', token])`.
  // The `ws` lib is a drop-in polyfill, so the stock y-websocket provider still speaks the usual protocol.
  const wsWithAuth = (url) => new WebSocket(url, ['bearer', token]);
  const provider = new WebsocketProvider(WS, roomId, doc, { WebSocketPolyfill: wsWithAuth, disableBc: true });
  provider.awareness.setLocalStateField('user', { name: user });
  const closes = [];
  provider.on('connection-close', (e) => e && closes.push(e.code));
  const text = doc.getText('content'); // must match YTEXT_KEY
  return { doc, provider, text, closes, get value() { return text.toString(); } };
}

const results = [];
const check = (name) => { results.push(name); console.log(`  PASS  ${name}`); };

async function main() {
  const dbDir = mkdtempSync(join(tmpdir(), 'collab-e2e-'));
  const procs = [];
  const clients = [];
  let mockLlm;
  const spawnProc = (cmd, args, opts) => { const p = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'], ...opts }); procs.push(p); return p; };

  try {
    console.log('Starting mongod + server…');
    // Mock of the Groq OpenAI-compatible Chat Completions API: streams three deltas (or returns joined when stream=false).
    const parts = ['Hello ', '**wor', 'ld**'];
    mockLlm = http.createServer((req, res) => {
      let body = '';
      req.on('data', (c) => (body += c));
      req.on('end', async () => {
        if (!JSON.parse(body).stream) {
          res.setHeader('content-type', 'application/json');
          return res.end(JSON.stringify({ choices: [{ message: { content: parts.join('') } }] }));
        }
        res.writeHead(200, { 'content-type': 'text/event-stream' });
        for (const content of parts) {
          res.write(`data: ${JSON.stringify({ choices: [{ delta: { content } }] })}\n\n`);
          await sleep(150);
        }
        res.end('data: [DONE]\n\n');
      });
    }).listen(MOCK_LLM_PORT, '127.0.0.1');
    const mg = spawnProc('mongod', ['--dbpath', dbDir, '--port', String(MONGO_PORT), '--bind_ip', '127.0.0.1']);
    mg.stderr.on('data', (d) => process.stderr.write(`[mongod] ${d}`));
    await until(async () => (await new Promise((resolve) => {
      const s = net.connect(MONGO_PORT, '127.0.0.1');
      s.on('connect', () => { s.destroy(); resolve(true); });
      s.on('error', () => resolve(false));
    })), 'mongod up', 60000);

    const server = spawnProc(process.execPath, ['src/index.js'], {
      cwd: SERVER_DIR,
      env: {
        ...process.env, PORT: String(API_PORT), JWT_SECRET: 'e2e-secret', AUTO_SNAPSHOT_MINUTES: '0.02',
        GROQ_API_KEY: 'test-key', GROQ_BASE_URL: `http://127.0.0.1:${MOCK_LLM_PORT}`,
        MONGO_URI: `mongodb://127.0.0.1:${MONGO_PORT}/collab_e2e`, CLIENT_ORIGIN: 'http://localhost:5173',
      },
    });
    server.stderr.on('data', (d) => process.stderr.write(`[server] ${d}`));
    await until(async () => (await api('/auth/me')).status === 401, 'server up', 60000);

    // ---- users + room -------------------------------------------------------------------------
    const stamp = Date.now();
    const reg = async (name) => (await api('/auth/register', { method: 'POST', body: { name, email: `${name}${stamp}@t.dev`, password: 'secret123' } })).data;
    const owner = await reg('owner'); const editor = await reg('editor'); const viewer = await reg('viewer');
    const created = await api('/rooms', { method: 'POST', token: owner.token, body: { title: 'e2e', language: 'javascript' } });
    const room = created.data.room;
    assert.equal(room.role, 'owner');

    // ---- 1b. invite token default role = viewer ------------------------------------------------
    const joinedViewer = await api('/rooms/join', { method: 'POST', token: viewer.token, body: { shareToken: room.shareToken } });
    assert.equal(joinedViewer.data.room.role, 'viewer');
    check('invite link grants the default role: viewer');

    // owner switches invite role to editor (PATCH /share), editor joins with the same token
    const share = await api(`/rooms/${room.id}/share`, { method: 'PATCH', token: owner.token, body: { shareRole: 'editor' } });
    assert.equal(share.data.room.shareRole, 'editor');
    const joinedEditor = await api('/rooms/join', { method: 'POST', token: editor.token, body: { shareToken: room.shareToken } });
    assert.equal(joinedEditor.data.room.role, 'editor');
    check('PATCH /share changes the role granted by the invite link');

    // regenerate invalidates the old token
    const regen = await api(`/rooms/${room.id}/share`, { method: 'PATCH', token: owner.token, body: { regenerate: true } });
    assert.notEqual(regen.data.room.shareToken, room.shareToken);
    assert.equal((await api('/rooms/join', { method: 'POST', token: viewer.token, body: { shareToken: room.shareToken } })).status, 404);
    check('regenerate invalidates the old invite link');

    // ---- 1a. live typing + cursors -------------------------------------------------------------
    const o = openClient(room.id, 'owner', owner.token);
    const e = openClient(room.id, 'editor', editor.token);
    const v = openClient(room.id, 'viewer', viewer.token);
    clients.push(o, e, v);
    await until(() => [o, e, v].every((c) => c.provider.synced), 'all providers synced');

    o.text.insert(0, 'hello');
    await until(() => e.value === 'hello' && v.value === 'hello', 'owner edit reaches editor + viewer');
    e.text.insert(5, ' world');
    await until(() => o.value === 'hello world' && v.value === 'hello world', 'editor edit reaches owner + viewer');
    check('live typing: owner <-> editor, viewer receives');

    await until(() => o.provider.awareness.getStates().size >= 3, 'awareness shows 3 peers');
    check('presence/cursors: each client sees all 3 peers (awareness)');

    // ---- 1b. viewer (modified client) cannot write ----------------------------------------------
    v.text.insert(v.text.length, ' HACKED'); // stock provider happily SENDS this; the server must drop it
    assert.ok(v.value.endsWith('HACKED'), 'viewer can type locally (client-side only)');
    await sleep(700);
    assert.equal(o.value, 'hello world', 'owner unaffected');
    assert.equal(e.value, 'hello world', 'editor unaffected');
    const probe = openClient(room.id, 'probe', owner.token);
    clients.push(probe);
    await until(() => probe.provider.synced, 'probe synced');
    assert.equal(probe.value, 'hello world', 'server state does not contain the viewer write');
    check('viewer writes are dropped by the server (fresh client never sees HACKED)');

    // ---- 3. auto-snapshot while the room is active (server started with a ~1s interval) -----------
    const autos = async () => (await api(`/rooms/${room.id}/versions`, { token: owner.token })).data.versions.filter((x) => x.kind === 'auto');
    await until(async () => (await autos()).length >= 1, 'an auto snapshot appears', 8000);
    await sleep(2500); // let the last edits get their snapshot
    const baseline = (await autos()).length;
    await sleep(3000); // idle: no edits -> no further snapshots
    assert.equal((await autos()).length, baseline, 'no new auto snapshot when nothing changed');
    check('auto-snapshot is created for an active, changed room and skipped when idle');

    // ---- 2. members: only owner may manage ----------------------------------------------------
    assert.equal((await api(`/rooms/${room.id}/members/${viewer.user.id}`, { method: 'PATCH', token: editor.token, body: { role: 'editor' } })).status, 403);
    assert.equal((await api(`/rooms/${room.id}/members`, { token: viewer.token })).status, 403);
    check('members endpoints are owner-only (403 for others)');

    const list = await api(`/rooms/${room.id}/members`, { token: owner.token });
    assert.deepEqual(list.data.members.map((m) => m.role).sort(), ['editor', 'viewer']);
    assert.equal((await api(`/rooms/${room.id}/members/${editor.user.id}`, { method: 'PATCH', token: owner.token, body: { role: 'owner' } })).status, 400);
    assert.equal((await api(`/rooms/${room.id}/members/${'0'.repeat(24)}`, { method: 'DELETE', token: owner.token })).status, 404);
    check('member list + input validation (bad role 400, unknown member 404)');

    // ---- 6. zod validation on bodies ------------------------------------------------------------
    const bad = await api('/auth/register', { method: 'POST', body: { name: 'x', email: 'not-an-email', password: 'secret123' } });
    assert.equal(bad.status, 400);
    assert.match(bad.data.error, /^email:/);
    assert.equal((await api('/auth/register', { method: 'POST', body: { name: 'x', email: 'a@b.dev', password: '123' } })).status, 400);
    assert.equal((await api('/rooms', { method: 'POST', token: owner.token, body: { title: '   ' } })).status, 400);
    assert.equal((await api(`/rooms/${room.id}/versions`, { method: 'POST', token: owner.token, body: { label: 'x'.repeat(500) } })).status, 400);
    assert.equal((await api(`/rooms/${room.id}/members/not-an-id`, { method: 'DELETE', token: owner.token })).status, 400);
    check('zod rejects invalid bodies/params with 400 + readable message');

    // ---- 2. downgrade editor -> viewer kicks the live socket (4001) and is then enforced --------
    const down = await api(`/rooms/${room.id}/members/${editor.user.id}`, { method: 'PATCH', token: owner.token, body: { role: 'viewer' } });
    assert.equal(down.status, 200);
    await until(() => e.closes.includes(4001), 'editor socket closed with 4001');
    assert.equal((await api(`/rooms/${room.id}`, { token: editor.token })).data.room.role, 'viewer');
    await until(() => e.provider.wsconnected, 'editor reconnected');
    await until(() => e.provider.synced, 'editor re-synced');
    e.text.insert(0, 'DOWNGRADED-WRITE ');
    await sleep(700);
    assert.equal(o.value, 'hello world', 'downgraded editor can no longer write');
    check('role change closes live socket (4001); downgraded editor cannot write after reconnect');

    // ---- 2. upgrade back works the same way ----------------------------------------------------
    // (drop the stale tab first: its offline local edit would otherwise sync once it becomes an editor again)
    e.provider.destroy();
    await api(`/rooms/${room.id}/members/${editor.user.id}`, { method: 'PATCH', token: owner.token, body: { role: 'editor' } });
    const e2 = openClient(room.id, 'editor2', editor.token);
    clients.push(e2);
    await until(() => e2.provider.synced, 'e2 synced');
    e2.text.insert(e2.text.length, '!');
    await until(() => o.value === 'hello world!', 'upgraded editor writes again');
    check('upgrade viewer -> editor takes effect');

    // ---- 2. remove viewer: socket closed with 4003 + REST access gone ---------------------------
    const del = await api(`/rooms/${room.id}/members/${viewer.user.id}`, { method: 'DELETE', token: owner.token });
    assert.equal(del.status, 204);
    await until(() => v.closes.includes(4003), 'viewer socket closed with 4003');
    v.provider.disconnect();
    assert.equal((await api(`/rooms/${room.id}`, { token: viewer.token })).status, 403);
    check('removing a member closes live socket (4003) and revokes REST access');

    // ---- 5. AI explain streams over SSE (mock Anthropic upstream) --------------------------------
    const sseRes = await fetch(`${API}/rooms/${room.id}/explain`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream', Authorization: `Bearer ${owner.token}` },
      body: JSON.stringify({ code: 'let x = 1', language: 'javascript' }),
    });
    assert.equal(sseRes.status, 200);
    assert.match(sseRes.headers.get('content-type'), /text\/event-stream/);
    const arrivals = [];
    let raw = '';
    for await (const chunk of sseRes.body) { raw += Buffer.from(chunk).toString(); arrivals.push(Date.now()); }
    const tokens = [...raw.matchAll(/event: token\ndata: (.*)\n/g)].map((m) => JSON.parse(m[1]).text);
    assert.deepEqual(tokens, ['Hello ', '**wor', 'ld**'], 'text deltas are forwarded in order');
    assert.ok(raw.trimEnd().endsWith('event: done\ndata: {}'), 'stream ends with a done event');
    assert.ok(arrivals.length >= 2, 'tokens arrive incrementally, not as one buffered body');
    const jsonRes = await api(`/rooms/${room.id}/explain`, { method: 'POST', token: owner.token, body: { code: 'let x = 1' } });
    assert.equal(jsonRes.data.explanation, 'Hello **world**');
    assert.equal((await api(`/rooms/${room.id}/explain`, { method: 'POST', token: owner.token, body: {} })).status, 400);
    check('AI explain streams token events over SSE (plus JSON fallback and validation)');

    // ---- persistence ---------------------------------------------------------------------------
    clients.splice(0).forEach((c) => { c.provider.destroy(); c.doc.destroy(); });
    await sleep(3500); // > PERSIST_DEBOUNCE_MS, doc unloaded when last client left
    const again = openClient(room.id, 'again', owner.token);
    clients.push(again);
    await until(() => again.provider.synced && again.value === 'hello world!', 'persisted text reloads');
    check('text persists in MongoDB and reloads after everyone left');

    console.log(`\nAll ${results.length} checks passed.`);
  } finally {
    clients.forEach((c) => { try { c.provider.destroy(); } catch { /* ignore */ } });
    procs.reverse().forEach((p) => p.kill());
    mockLlm?.close();
    await sleep(500);
    try { rmSync(dbDir, { recursive: true, force: true }); } catch { /* mongod may still hold files */ }
  }
}

main().then(() => process.exit(0), (err) => { console.error('\nFAILED:', err); process.exit(1); });
