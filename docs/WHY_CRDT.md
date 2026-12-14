# Why CRDTs (Yjs) instead of Operational Transformation (OT)

When two users edit the same document at the same time, their edits race over the network and arrive in different orders. Both **Operational Transformation (OT)** and **Conflict-free Replicated Data Types (CRDTs)** guarantee that every replica ends up with the exact same text; they differ in where the complexity lives.

## How OT works (and where it hurts)

In OT (used by Google Docs):
1. Each client sends operations as `(index, insert/delete)` relative to a server revision.
2. A **central server** imposes a single global order and transforms every incoming operation against all concurrent operations it has already accepted.
3. Clients can only have one unacknowledged batch in flight cleanly; offline edits require buffering and transforming an entire local queue against the server's stream.

The hard part is writing the transform matrix $T(op_a, op_b)$ for every pair of operations (insert/insert, insert/delete, delete/delete, formatting, undo) so that **TP1 / TP2 convergence properties** hold. Subtle off-by-one bugs have been famous in OT implementations for decades.

## How Yjs (a sequence CRDT) works here

Yjs models the document as a doubly-linked list of **Items**, each identified by a globally unique `(clientID, clock)` pair:
- **No index shifting**: an insertion says *"insert `'x'` right after item `(client=42, clock=7)`"*, never *"insert `'x'` at offset 12"*. Even if another user deleted characters 0–5, `(42, 7)` is still unambiguous.
- **Deterministic tie-breaking**: if two users insert after the exact same item at the same time, Yjs orders them deterministically by `clientID` (the YATA algorithm).
- **Commutative, associative, idempotent**: updates can arrive out of order, get buffered, or be delivered twice (`Y.applyUpdate` ignores already-seen `(client, clock)` ids) and all replicas still converge to bit-identical state.
- **Terse binary encoding**: consecutive characters typed by one user collapse into a single `Item` struct, and updates are exchanged as small `Uint8Array`s (`y-protocols/sync`).

## Why it fits this architecture

| Concern | With OT | With Yjs in this project |
|---|---|---|
| **Server simplicity** | Server must parse and transform every edit against revision history | Server hosts an in-memory `Y.Doc`; `sync/protocol.js` only checks `hasRole(ws.role, 'editor')` and calls `syncProtocol.readSyncMessage` |
| **Offline / reconnect** | Requires custom rebase/transform logic | Stock `y-websocket` exchanges a compact **state vector** on reconnect and fetches only the missing delta |
| **Multi-instance scaling** | Must route a room's writes through one leader or serialize on Redis | Any instance can apply `Y.applyUpdate` from Redis pub/sub in any order (`sync/pubsub.js`) and still converge |
| **Persistence** | Usually snapshots + oplog with strict sequence numbers | Append-only `doc_updates` rows merged with `Y.mergeUpdates()` and compacted with `Y.encodeStateAsUpdate()` |
| **Undo/Redo** | Complex per-user transform | `Y.UndoManager` tracks only the local user's `origin` and undoes their own edits without reverting peers' work |

## Trade-offs we accepted

- **Tombstones**: deleted characters stay as lightweight metadata so concurrent edits referencing them still resolve. `Y.Doc({ gc: true })` (enabled in `SharedDoc`) strips deleted content and keeps only `(id, length)` tombstones.
- **Access control is server-side**: CRDTs assume peers can generate valid updates. A malicious viewer *can* mutate their local `Y.Doc`, so `sync/protocol.js` drops `SyncStep2` and `Update` messages whenever `!hasRole(ws.role, 'editor')`.
