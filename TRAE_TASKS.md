# Tasks for TRAE (in priority order)

Context for TRAE: read `README.md` first, then the `README.md` inside any folder before editing it.
Keep the existing structure and comment style. Don't change the y-websocket protocol on the server
(the client uses stock `y-websocket`).

## 1. Verify the base (30 min)
- [x] Run Mongo + server + client; open two browsers; confirm live typing and cursors (verified via `server/scripts/e2e.mjs` against real `mongod` + stock `y-websocket` clients).
- [x] Create a viewer (invite token with default role) and confirm they cannot edit AND that a modified
      client cannot write (server drops it).

## 2. Sharing and members UI
- [x] `client/src/components/Room/ShareModal.jsx`: show invite link, role dropdown (calls `PATCH /share`), regenerate.
- [x] Route `/join/:token` that calls `roomsApi.join` and redirects to the room.
- [x] Server: `PATCH/DELETE /api/rooms/:roomId/members/:userId` (owner only) in `rooms.controller.js`.
- [x] Server: kick/downgrade live sockets after a role change (`sync/docManager.js`: track `userId` per ws).

## 3. Persistence polish
- [x] Auto-snapshot every N minutes while a room is active (`services/snapshot.service.js`).
- [x] Version diff view in `VersionPanel` (e.g. with the `diff` package).

## 4. Runner
- [x] `client/src/lib/runner/pythonRunner.js` using Pyodide in a Web Worker (same `{logs,error}` shape).
- [x] Support top-level `await` and output length limits in `jsRunner.js`.

## 5. AI
- [x] Stream the explanation (SSE) from `ai.controller.js`; render markdown in `OutputPanel`.

## 6. Quality
- [x] `server/test/convergence.test.js` (vitest): N Y.Docs, random concurrent edits, shuffled update delivery, assert equal.
- [x] Zod validation for request bodies; central 401 handling on the client.
- [x] Dockerfile for server (`server/Dockerfile` + `.dockerignore`); deployment to Render/Railway/Fly with `CLIENT_ORIGIN`, `JWT_SECRET`, `MONGO_URI` left for your cloud account.

## 7. Stand-out extras (resume)
- [x] Redis pub/sub so rooms sync across multiple server instances (`server/src/sync/pubsub.js` + `docker-compose.yml`).
- [x] Benchmark: 10+ simulated editors, report p95 latency in `docs/benchmarks.md` (`server/scripts/benchmark.mjs`).
- [x] `docs/WHY_CRDT.md`, architecture diagram (`docs/ARCHITECTURE.md`) and a demo GIF (`docs/demo.gif`) in the README.
