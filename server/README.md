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
| `src/utils/` | Small helpers (JWT) |
| `.env.example` | Copy to `.env` |

## Run
```
cp .env.example .env
npm install
npm run dev
```

## TODO for TRAE
- Add tests (`vitest`): see `src/sync/README.md` for the convergence test idea.
- Add Dockerfile for deployment.
