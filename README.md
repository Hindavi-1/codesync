# Real-Time Collaborative Code Editor

Multiple users edit the same file at once and see each other's cursors. Built on **Yjs CRDTs**
over a **custom WebSocket sync server**, with role-based rooms, MongoDB persistence, version history,
in-browser JS/Python execution, and streaming AI explanations.

It works on whole **multi-file projects**, not just a single buffer: a VS Code-style **Explorer** shows
the real folder tree, you can **upload files or an entire folder** (paths preserved and synced to every
editor), Python rooms run **multi-file programs** (sibling `import`s and `open()` work), and a built-in
**virtual terminal** runs cross-platform commands against the room's files.

![Collaborative editing demo](./docs/demo.gif)

## Status

| Feature | State |
|---|---|
| Email/password auth (JWT) + central 401 handling | Done |
| Rooms + roles (owner / editor / viewer), invite token + `/join/:token` | Done |
| Share modal + member management UI + kick/downgrade live sockets | Done |
| Delete room (owner): UI button + live clients disconnected, in-memory doc dropped | Done |
| Real-time sync (Yjs) + live cursors (Awareness) | Done |
| Server-side permission enforcement (viewer writes dropped) | Done (verified) |
| Persistence (debounced update log + compaction) | Done |
| Version history (save / preview / diff / restore / auto-snapshots) | Done |
| In-browser JS runner (Web Worker, top-level `await`, output limits) | Done |
| In-browser Python runner (Pyodide Web Worker) | Done |
| Multi-file Python runs (sibling `import`, `open()`) | Done |
| VS Code-style Explorer (folder tree) + file/folder upload | Done |
| Virtual terminal (cross-platform commands on room files) | Done |
| AI "Explain" (streaming SSE + markdown output) | Done (needs API key) |
| AI "Refactor" (inline diff preview + Accept/Reject, applied to the shared doc) | Done (needs API key) |
| Input validation (zod) + Vitest suite + Docker | Done |
| Optional Redis pub/sub scaling + 12-editor benchmark | Done |
| Hardening: helmet, fail-loud `JWT_SECRET`, token revocation, per-user AI limit, WS auth via subprotocol | Done |

## Architecture

See [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md) for the sequence diagram and [docs/WHY_CRDT.md](./docs/WHY_CRDT.md) for why Yjs CRDTs were chosen over Operational Transformation.

```mermaid
flowchart LR
  subgraph Browsers
    A["Browser A (owner/editor)<br/>React + CodeMirror 6 + Y.Doc"]
    B["Browser B (viewer)<br/>React + CodeMirror 6 + Y.Doc"]
  end
  subgraph Server["Node.js Server (Express + ws)"]
    REST["REST API + zod<br/>/api/* (JWT)"]
    WS["sync/wsServer.js<br/>JWT + role at upgrade"]
    DM["sync/docManager.js<br/>SharedDoc + protocol.js"]
    REST -->|applyRoleChange| DM
    WS --> DM
  end
  DB[("MongoDB<br/>users, rooms, doc_updates, versions")]
  R[("Redis pub/sub<br/>(optional REDIS_URL)")]

  A -->|REST| REST
  A <-->|WS binary Yjs| WS
  B <-->|WS binary Yjs| WS
  DM -->|debounced 2s + snapshots| DB
  REST --> DB
  DM <-->|room:id| R
```

Key design decisions
- **Custom sync server** that speaks the standard y-websocket protocol, so the stock client works unchanged while the server controls auth and permissions.
- **Roles enforced on the server** at upgrade time, per message (`protocol.js` drops viewer writes), and on role changes (`applyRoleChange` immediately updates/closes live sockets with `4001`/`4003`).
- **Debounced persistence + auto-snapshots**: updates are merged and written every ~2s, compacted after 200 rows, auto-snapshotted every `AUTO_SNAPSHOT_MINUTES` (default 5) while active, and the `Y.Doc` is unloaded when idle.
- **Restore creates a new change** instead of rewriting history, so all clients stay consistent.
- **Code runs in the browser** (Web Workers for JS and Pyodide for Python), never on the server.
- **Horizontal scaling (optional)**: set `REDIS_URL` to synchronize Yjs updates, awareness, and member kicks across multiple server instances (`sync/pubsub.js`).

## Benchmarks

Measured with 12 concurrent simulated editors against a live MongoDB + Node server (`npm run benchmark` in `server/`):
- **p50**: 338.81 ms · **p95**: 1,162.24 ms across 1,980 fan-out deliveries, 100% converged. See [docs/benchmarks.md](./docs/benchmarks.md).

## Folder map
```
codesync/
├─ docker-compose.yml     local MongoDB (+ optional Redis under profile `scale`)
├─ render.yaml            one-click Render blueprint (server + client)
├─ docs/                  ARCHITECTURE.md, WHY_CRDT.md, benchmarks.md, demo.gif
├─ server/                Node + Express + ws + Dockerfile (each folder has README.md)
│  ├─ src/{config,models,middleware,validation,routes,controllers,services,sync,utils}
│  ├─ test/               Vitest suite (CRDT convergence, sync roles, pub/sub)
│  └─ scripts/            e2e.mjs, benchmark.mjs
└─ client/                React + Vite + CodeMirror + Yjs
   └─ src/{api,context,pages,components,hooks,lib,styles}
```

## Quick start
```bash
docker compose up -d                         # MongoDB (add --profile scale for Redis)

cd server && cp .env.example .env && npm install && npm run dev      # :4000
cd client && cp .env.example .env && npm install && npm run dev      # :5173
```
Open http://localhost:5173 in two browsers (or one normal + one incognito window), register two users,
create a room in one, click **Share** to copy the invite link (`/join/<token>`) and manage member roles.

### Tests & verification
```bash
cd server
npm test          # Vitest: CRDT convergence, sync permissions, Redis pub/sub bridge (no DB needed)
npm run e2e       # End-to-end against real mongod + stock y-websocket client
npm run benchmark # 12-editor sync latency benchmark
```

### Deploy on Render (two services)

[`render.yaml`](./render.yaml) is a ready-to-use [Blueprint](https://render.com/docs/blueprint-spec)
that creates both halves of the app:

| Service | Type | What it runs |
|---|---|---|
| `codesync-server` | Web Service (Docker) | REST API + Yjs WebSocket sync (`server/Dockerfile`) |
| `codesync-client` | Static Site | The built React app (`client/`, Vite) |

**1. Push this repo to GitHub** — Render deploys from a Git repo, so commit and push your branch first.

**2. Create a MongoDB database** — a free [MongoDB Atlas](https://www.mongodb.com/atlas) cluster works.
Copy its connection string (`mongodb+srv://…`) for `MONGO_URI`.

**3. In Render:** **New → Blueprint**, select the repo. Render reads `render.yaml` and asks for the
values marked `sync: false` (the two services only learn each other's URLs after the first deploy):
- `codesync-server` → `MONGO_URI` (Atlas string), `CLIENT_ORIGIN` (leave blank if unknown), optional `GROQ_API_KEY`.
- `codesync-client` → `VITE_API_URL`, `VITE_WS_URL` (leave blank if unknown).

**4. After the first deploy**, copy each service's URL from the dashboard and connect them
(Environment tab → edit → save, which triggers a redeploy):

| Where | Variable | Value |
|---|---|---|
| codesync-client | `VITE_API_URL` | `https://codesync-server.onrender.com/api` |
| codesync-client | `VITE_WS_URL` | `wss://codesync-server.onrender.com/ws` |
| codesync-server | `CLIENT_ORIGIN` | `https://codesync-client.onrender.com` |

`VITE_*` values are baked in at **build** time, so the client must be rebuilt after you change them
(saving the env var does this). Your app is then live at `https://codesync-client.onrender.com`.

> Free Render instances sleep when idle, so the first request after a pause takes a few seconds to
> wake. WebSockets are supported on Render Web Services (not on serverless hosts).

### Deploy (Docker, any host)
`server/Dockerfile` also runs on Railway, Fly.io, etc. with `MONGO_URI`, `JWT_SECRET`, `CLIENT_ORIGIN`
and optionally `GROQ_API_KEY`, `AI_MODEL`, `REDIS_URL`, `AUTO_SNAPSHOT_MINUTES`. Host the client build
(`client/dist`) anywhere static and point `VITE_API_URL` / `VITE_WS_URL` at the server.

## Guide — what things do & how to run them

New here? This section is the hands-on tour. Everything below happens inside a **room**.

### Run code (the ▶ Run button and the input boxes)
1. Open a room and write or paste code in the editor. The **language is fixed when the room is
   created** (JavaScript or Python).
2. Click **▶ Run** (or press the shortcut). Code executes **in your browser**, never on the server:
   - **JavaScript** runs in a Web Worker (top-level `await` works).
   - **Python** runs via **Pyodide** — the *first* Python run downloads the interpreter, so it is
     slower than later runs.
3. **Input boxes appear automatically.** If your code calls `input()` (Python) or reads stdin, the
   app counts the calls and shows exactly that many boxes — fill them and press Run again. There is
   **no `input()` prompt on the server**, so `input("Name:")` reads from these boxes.
4. **Multi-file Python works.** If a room has more than one file, sibling files are staged into a
   virtual `/project` folder, so `import helpers` and `open("data.txt")` resolve to your room files.

### Files & folders (the Explorer, like VS Code)
- The **Explorer** on the left shows the real folder tree — a file named `src/utils/helpers.py`
  appears inside a `src/utils` folder automatically.
- **+ new file** — create a file; type a `/` in the name to drop it into a folder (e.g. `src/util`).
- **⬆ upload files** — add one or many files at once.
- **📁 upload a folder** — upload an entire folder; its paths are preserved and synced to everyone.
- **⇅** collapses/expands all folders. Hover a file for a **×** to delete it (the `main` file is kept).
- The tab bar (top of the editor) shows open files by base name; the folder lives in the tree/tooltip.

### Terminal (virtual, cross-platform)
Toggle it with the **`>_`** toolbar button. It is a **safe virtual shell** that operates on the
room's own files — it accepts both Linux/macOS and PowerShell/CMD spellings, so it feels familiar
on any machine. Use **↑ / ↓** to scroll through command history.

| Command | Aliases | What it does | Example |
|---|---|---|---|
| `ls` | `dir` | list a folder | `ls src` |
| `cd` | — | change folder (`..` up, `/` root) | `cd src/utils` |
| `pwd` | — | print the current folder | `pwd` |
| `cat` | `type` | print a file's contents | `cat main.py` |
| `echo` | — | print text, or write it to a file | `echo hi > note.txt` · `echo more >> note.txt` |
| `mkdir` | `md` | create a folder | `mkdir assets` |
| `touch` | — | create an empty file | `touch todo.txt` |
| `rm` | `del` | delete a file (a folder needs `-r`) | `rm old.js` · `rm -r build` |
| `cp` | `copy` | copy a file | `cp a.py backup.py` |
| `mv` | `ren`, `move` | move or rename | `mv a.py b.py` |
| `tree` | — | print the whole folder tree | `tree` |
| `open` | `code`, `edit` | open a file in the editor | `open main.py` |
| `run` | `py`, `python`, `node`, `js` | run the active (or named) file | `run` · `python main.py` |
| `clear` | `cls` | clear the terminal | `clear` |
| `whoami`, `date`, `help` | — | current user, date/time, command list | `help` |

> `echo >`, `mkdir`, `touch`, `rm`, `cp`, `mv` **write** to the room. Viewers are read-only and get
> `permission denied (this room is read-only for you)`.

### Roles (who can do what)
| Role | Edit files | Run code | Manage members / delete room |
|---|---|---|---|
| **owner** | yes | yes | yes |
| **editor** | yes | yes | no |
| **viewer** | no (writes are dropped by the server) | yes | no |

Share from the **Share** button: copy the invite link (`/join/<token>`) or change each member's role.
Role changes apply to live connections immediately.

### Version history
**Save** a snapshot with a label, **preview** it, **diff** against the current document, or
**restore** it. Restoring applies as a *new* change (nothing is rewritten), so every editor stays in
sync. Auto-snapshots also run every `AUTO_SNAPSHOT_MINUTES` while a room is active.

### AI assistance (✨ Explain · ♻ Refactor)
Select code (or nothing) and use the editor toolbar or the command palette (Ctrl/Cmd-K):
- **✨ Explain** — streams a markdown explanation into the output panel.
- **♻ Refactor** — the model returns refactored code, shown as an **inline diff** over the live
  document (red = removed, green = added) with a floating **Accept / Reject** bar. Accept applies the
  change to the shared file as one undoable Yjs transaction (peers see it too); Reject discards it.
  With a selection, only that region is rewritten, but the **whole file is sent as context** so the
  model won't duplicate imports or helpers. Switch files and a pending review is dropped.

Requires `GROQ_API_KEY` (and `AI_MODEL`) on the server; AI calls are limited to 10/min per user.

## REST API
| Method | Path | Min role | Description |
|---|---|---|---|
| POST | /api/auth/register | – | `{email,name,password}` → `{token,user}` |
| POST | /api/auth/login | – | `{email,password}` |
| GET | /api/auth/me | auth | Current user |
| POST | /api/auth/logout | auth | Revoke the user's tokens (bumps token version) |
| GET | /api/rooms | auth | Rooms I own or joined |
| POST | /api/rooms | auth | `{title,language}` |
| POST | /api/rooms/join | auth | `{shareToken}` |
| GET | /api/rooms/:id | viewer | Room + my role |
| DELETE | /api/rooms/:id | owner | Delete room + data |
| PATCH | /api/rooms/:id/share | owner | `{shareRole, regenerate}` |
| GET | /api/rooms/:id/members | owner | List members with roles |
| PATCH | /api/rooms/:id/members/:uid | owner | `{role}` + close/downgrade live sockets |
| DELETE | /api/rooms/:id/members/:uid | owner | Remove member + kick live sockets |
| GET | /api/rooms/:id/versions | viewer | List snapshots |
| POST | /api/rooms/:id/versions | editor | `{label}` snapshot current doc |
| GET | /api/rooms/:id/versions/:vid | viewer | `{text}` preview |
| POST | /api/rooms/:id/versions/:vid/restore | editor | Apply as new change |
| POST | /api/rooms/:id/explain | viewer | `{code,language,task,selection}` → SSE stream or JSON fallback; `task` = explain (default) / refactor / comment / complete; `selection` (refactor) = region to rewrite (10/min per user) |

## WebSocket protocol
`ws://localhost:4000/ws/<roomId>`; the JWT travels as the `bearer` WebSocket subprotocol
(`Sec-WebSocket-Protocol: bearer, <JWT>`), never in the query string. Binary y-websocket messages
(`0` = sync, `1` = awareness). Close codes: `401`/`403`/`404` at HTTP upgrade; `4001` role changed
(reconnect), `4003` removed from room, `4004` room deleted.

## Gotchas
- Server and client must use the same `YTEXT_KEY` (`content`).
- WebSockets need a host that supports them (Render, Railway, Fly.io; not serverless).
- Don't run user code on the server unless sandboxed (Docker / Judge0).
