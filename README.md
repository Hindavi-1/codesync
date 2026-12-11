# Real-Time Collaborative Code Editor

Multiple users edit the same file at once and see each other's cursors. Built on **Yjs CRDTs**
over a **custom WebSocket sync server**, with role-based rooms, MongoDB persistence and version history.

## Status
Basic version is complete and runnable. See **[TRAE_TASKS.md](./TRAE_TASKS.md)** for what to build next.

| Feature | State |
|---|---|
| Email/password auth (JWT) | Done |
| Rooms + roles (owner / editor / viewer), invite token | Done |
| Real-time sync (Yjs) + live cursors (Awareness) | Done |
| Server-side permission enforcement (viewer writes dropped) | Done (verified) |
| Persistence (debounced update log + compaction) | Done |
| Version history (save / preview / restore) | Done |
| In-browser JS runner (Web Worker, timeout) | Done |
| AI "Explain" (server-side LLM call) | Done (needs API key) |
| Python runner (Pyodide) | TODO |
| Member management UI, kick on role change | TODO |
| Tests, deployment, Redis scaling | TODO |

## Architecture
```
Browser: React + CodeMirror 6 + Y.Doc + Awareness
   │  REST  (/api/*, JWT)                │  WebSocket  ws://host/ws/<roomId>?token=JWT
   ▼                                     ▼
Express controllers ─────────────  sync/wsServer.js  (verify JWT + room role at upgrade)
   │                                     │
   │                                sync/docManager.js  (1 in-memory Y.Doc per active room)
   │                                     │  protocol.js: viewers' writes are dropped
   ▼                                     ▼
MongoDB: users, rooms, doc_updates (append-only Yjs updates), versions (snapshots)
```
Key design decisions
- **Custom sync server** that speaks the standard y-websocket protocol, so the stock client works but we control auth and permissions.
- **Roles enforced on the server** at upgrade time and per message; client read-only is just UX.
- **Debounced persistence**: updates are merged and written every ~2s, compacted after 200 rows, and the Y.Doc is unloaded when the last client leaves.
- **Restore creates a new change** instead of rewriting history, so all clients stay consistent.
- **Code runs in the browser** (Web Worker), never on the server.

## Folder map
```
collab-code-editor/
├─ docker-compose.yml     local MongoDB
├─ TRAE_TASKS.md          ordered task list + prompts for TRAE
├─ docs/                  design notes, diagrams, benchmarks (to write)
├─ server/                Node + Express + ws   (each folder has its own README.md)
│  └─ src/{config,models,middleware,routes,controllers,services,sync,utils}
└─ client/                React + Vite + CodeMirror + Yjs
   └─ src/{api,context,pages,components,hooks,lib,styles}
```
Every folder contains a `README.md` stating what it should contain and its TODOs.

## Quick start
```bash
docker compose up -d                         # MongoDB (or use your own / Atlas)

cd server && cp .env.example .env && npm install && npm run dev      # :4000
cd client && cp .env.example .env && npm install && npm run dev      # :5173
```
Open http://localhost:5173 in two browsers (or one normal + one incognito window), register two users,
create a room in one, copy the invite token (Copy invite), and join from the other.
Invite links default to the **viewer** role; change it with `PATCH /api/rooms/:id/share {"shareRole":"editor"}`
(UI for this is a TODO).

## REST API
| Method | Path | Min role | Description |
|---|---|---|---|
| POST | /api/auth/register | – | `{email,name,password}` → `{token,user}` |
| POST | /api/auth/login | – | `{email,password}` |
| GET | /api/auth/me | auth | Current user |
| GET | /api/rooms | auth | Rooms I own or joined |
| POST | /api/rooms | auth | `{title,language}` |
| POST | /api/rooms/join | auth | `{shareToken}` |
| GET | /api/rooms/:id | viewer | Room + my role |
| DELETE | /api/rooms/:id | owner | Delete room + data |
| PATCH | /api/rooms/:id/share | owner | `{shareRole, regenerate}` |
| GET | /api/rooms/:id/versions | viewer | List snapshots |
| POST | /api/rooms/:id/versions | editor | `{label}` snapshot current doc |
| GET | /api/rooms/:id/versions/:vid | viewer | `{text}` preview |
| POST | /api/rooms/:id/versions/:vid/restore | editor | Apply as new change |
| POST | /api/rooms/:id/explain | viewer | `{code,language}` → `{explanation}` (10/min) |

## WebSocket protocol
`ws://localhost:4000/ws/<roomId>?token=<JWT>`; binary y-websocket messages (`0` = sync, `1` = awareness).
Close codes at upgrade: 401 bad token, 403 not a member, 404 bad URL.

## Gotchas
- Server and client must use the same `YTEXT_KEY` (`content`).
- WebSockets need a host that supports them (Render, Railway, Fly.io; not serverless).
- Don't run user code on the server unless sandboxed (Docker / Judge0).
