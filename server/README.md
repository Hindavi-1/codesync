# server/

Node + Express + `ws` backend. ES modules (`"type": "module"`).

## Expected contents
| Path | Purpose |
|---|---|
| `src/index.js` | Entry: connects DB, mounts REST routes, attaches WebSocket server |
| `src/config/` | Env parsing, DB connection, constants |
| `src/models/` | Mongoose schemas (User, Room, DocUpdate, Version) |
| `src/middleware/` | Express middleware (auth, room role checks, errors) |
| `src/routes/` | Thin route files -> controllers |
| `src/controllers/` | Request handlers |
| `src/services/` | Business logic that isn't HTTP (persistence of Yjs updates) |
| `src/sync/` | The custom Yjs WebSocket sync server (the core of the project) |
| `src/validation/` | Request body schemas |
| `src/utils/` | Small helpers (JWT) |
| `test/` | `vitest` suite (sync, convergence, pubsub, validation) |
| `scripts/` | `benchmark.mjs`, `e2e.mjs` |
| `.env.example` | Copy to `.env` |
| `Dockerfile` | Production image for deployment |

## Run
```
cp .env.example .env
npm install
npm run dev
```

## Test
```
npm test
```
