# Tasks for TRAE (in priority order)

Context for TRAE: read `README.md` first, then the `README.md` inside any folder before editing it.
Keep the existing structure and comment style. Don't change the y-websocket protocol on the server
(the client uses stock `y-websocket`).

## 1. Verify the base (30 min)
- [ ] Run Mongo + server + client; open two browsers; confirm live typing and cursors.
- [ ] Create a viewer (invite token with default role) and confirm they cannot edit AND that a modified
      client cannot write (server drops it).

## 2. Sharing and members UI
- [ ] `client/src/components/Room/ShareModal.jsx`: show invite link, role dropdown (calls `PATCH /share`), regenerate.
- [ ] Route `/join/:token` that calls `roomsApi.join` and redirects to the room.
- [ ] Server: `PATCH/DELETE /api/rooms/:roomId/members/:userId` (owner only) in `rooms.controller.js`.
- [ ] Server: kick/downgrade live sockets after a role change (`sync/docManager.js`: track `userId` per ws).

## 3. Persistence polish
- [ ] Auto-snapshot every N minutes while a room is active (`services/snapshot.service.js`).
- [ ] Version diff view in `VersionPanel` (e.g. with the `diff` package).

## 4. Runner
- [ ] `client/src/lib/runner/pythonRunner.js` using Pyodide in a Web Worker (same `{logs,error}` shape).
- [ ] Support top-level `await` and output length limits in `jsRunner.js`.

## 5. AI
- [ ] Stream the explanation (SSE) from `ai.controller.js`; render markdown in `OutputPanel`.

## 6. Quality
- [ ] `server/test/convergence.test.js` (vitest): N Y.Docs, random concurrent edits, shuffled update delivery, assert equal.
- [ ] Zod validation for request bodies; central 401 handling on the client.
- [ ] Dockerfile for server, deploy (Render/Railway/Fly), set `CLIENT_ORIGIN`, `JWT_SECRET`, `MONGO_URI`.

## 7. Stand-out extras (resume)
- [ ] Redis pub/sub so rooms sync across multiple server instances.
- [ ] Benchmark: 10+ simulated editors, report p95 latency in `docs/benchmarks.md`.
- [ ] `docs/WHY_CRDT.md`, architecture diagram and a demo GIF in the README.

## Handy prompts
- "Read server/src/sync/README.md and implement TODO #1: kick a user's sockets when their role changes."
- "Create server/test/convergence.test.js with vitest as described in server/src/sync/README.md."
- "Implement client/src/lib/runner/pythonRunner.js with Pyodide in a Web Worker; follow lib/runner/README.md."
