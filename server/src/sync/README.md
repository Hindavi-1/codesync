# sync/  — the heart of the project

A custom server that speaks the **y-websocket wire protocol**, so the stock
`y-websocket` client (`WebsocketProvider`) connects to it unchanged.

## Files
- `protocol.js`   – message type ids + `handleMessage` (applies role rules) (DONE)
- `docManager.js` – `SharedDoc` (Y.Doc + awareness + connections), `getOrLoadDoc`, `applyRoleChange`, `kickUser` (DONE)
- `wsServer.js`   – HTTP upgrade: JWT auth + room role lookup, then hands socket to docManager (DONE)
- `pubsub.js`     – optional Redis pub/sub bridge (`REDIS_URL`) across server instances (DONE)

## Security model
Roles are decided at **upgrade time** (`wsServer.js`) and stored on the socket (`ws.role`).
`protocol.js` DROPS sync step-2 / update messages from viewers. Client read-only mode is UX only.
When a member's role changes via REST, `applyRoleChange` updates `ws.role` immediately, notifies sibling instances via Redis if configured, and closes live sockets with `4001` (role changed) or `4003` (removed).

## Remaining ideas
- Rate-limit / max message size per socket.
