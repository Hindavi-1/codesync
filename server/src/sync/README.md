# sync/  — the heart of the project

A custom server that speaks the **y-websocket wire protocol**, so the stock
`y-websocket` client (`WebsocketProvider`) connects to it unchanged.

## Files
- `protocol.js`   – message type ids + `handleMessage` (applies role rules) (DONE)
- `docManager.js` – `SharedDoc` (Y.Doc + awareness + connections), `getOrLoadDoc`, `applyRoleChange`, `kickUser` (DONE)
- `wsServer.js`   – HTTP upgrade router: `/ws/<roomId>` → Yjs sync, `/signal/<roomId>` → WebRTC relay (DONE)
- `upgradeAuth.js`– shared upgrade auth: `bearer, <JWT>` + tokenVersion + room-role lookup (DONE)
- `signalServer.js`– room-scoped WebRTC signaling relay: SDP offers/answers + ICE, keyed by awareness clientID (DONE)
- `pubsub.js`     – optional Redis pub/sub bridge (`REDIS_URL`) across server instances (DONE)

## WebRTC signaling (`/signal/<roomId>`)
Media never touches the server; peers exchange only SDP/ICE JSON frames, relayed room-scoped and
authorized exactly like `/ws` (see `upgradeAuth.js`). Wire format (JSON text frames):
- client → server: `{ t:'hello', pid }`, `{ t:'sig', to, payload }`
- server → client: `{ t:'welcome', self, peers }`, `{ t:'joined', pid }`, `{ t:'left', pid }`, `{ t:'sig', from, payload }`

Messages are capped at 64 KB and dead sockets are reaped with a ping/pong heartbeat.
The client (`hooks/useCall.js`) runs a full mesh: the peer that joins *last* sends the offer, which avoids offer glare.

## Security model
Roles are decided at **upgrade time** (`wsServer.js` / `signalServer.js` via `upgradeAuth.js`) and stored on the socket (`ws.role`).
`protocol.js` DROPS sync step-2 / update messages from viewers. Client read-only mode is UX only.
When a member's role changes via REST, `applyRoleChange` updates `ws.role` immediately, notifies sibling instances via Redis if configured, and closes live sockets with `4001` (role changed) or `4003` (removed).

## Remaining ideas
- Rate-limit / max message size per socket.
