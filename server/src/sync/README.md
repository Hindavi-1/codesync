# sync/  — the heart of the project

A custom server that speaks the **y-websocket wire protocol**, so the stock
`y-websocket` client (`WebsocketProvider`) connects to it unchanged.

## Files
- `protocol.js`   – message type ids + `handleMessage` (applies role rules) (DONE)
- `docManager.js` – `SharedDoc` (Y.Doc + awareness + connections), `getOrLoadDoc`, `closeDoc` (DONE)
- `wsServer.js`   – HTTP upgrade: JWT auth + room role lookup, then hands socket to docManager (DONE)

## Security model
Roles are decided at **upgrade time** (`wsServer.js`) and stored on the socket (`ws.role`).
`protocol.js` DROPS sync step-2 / update messages from viewers. Client read-only mode is UX only.

## TODO for TRAE
1. When a member's role is changed/removed via REST, close or downgrade their live sockets
   (keep a `Map<roomId, Set<ws>>` in docManager and expose `kickUser(roomId, userId)`).
2. Redis pub/sub adapter so multiple server instances share rooms (stretch goal).
3. Convergence test (`server/test/convergence.test.js`): spawn N `Y.Doc`s, apply random concurrent
   edits, exchange updates in random order, assert `toString()` identical for all.
4. Rate-limit / max message size per socket.
