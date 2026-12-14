# Architecture

## System overview

```
  Browser A (owner/editor)              Browser B (viewer)
  React + CodeMirror 6                  React + CodeMirror 6
  Y.Doc + Awareness + WebWorker         Y.Doc + Awareness + WebWorker
       │  REST (/api/*, JWT)                 │  WS  ws://host/ws/<roomId>?token=JWT
       ▼                                     ▼
  ┌──────────────────────────────────────────────────────────────────┐
  │ Node.js Server (Express + ws)                                    │
  │                                                                  │
  │  routes + validate(zod) ──▶ controllers ──▶ applyRoleChange()    │
  │                                                  │               │
  │  wsServer.js (JWT + Room.getRole at upgrade) ────┼──▶ docManager │
  │       │                                          │   (SharedDoc  │
  │       └─▶ protocol.js: drops viewer writes ◀─────┘    per room)  │
  └───────────┬───────────────────────────────┬──────────────────────┘
              │ (optional, REDIS_URL)         │ debounced (2s) / snapshots
              ▼                               ▼
     Redis pub/sub (`room:<id>`)      MongoDB: users, rooms,
     syncs updates, awareness &       doc_updates (merged Yjs updates),
     kicks across server instances    versions (manual + auto snapshots)
```

## Connect → Auth → Sync → Persist sequence

```mermaid
sequenceDiagram
  autonumber
  participant C as Client (y-websocket)
  participant WS as wsServer.js / protocol.js
  participant DM as docManager.js (SharedDoc)
  participant DB as MongoDB / persistence.service
  participant R as Redis pub/sub (optional)

  C->>WS: HTTP Upgrade /ws/:roomId?token=JWT
  WS->>WS: verifyToken(JWT) + Room.getRole(userId)
  alt invalid token or not a member
    WS-->>C: HTTP 401 / 403 (close)
  else authorized (owner / editor / viewer)
    WS->>DM: getOrLoadDoc(roomId)
    DM->>DB: loadDocState() if not in memory
    DM->>R: subscribe("room:" + roomId)
    WS-->>C: 101 Switching Protocols + SyncStep1 + Awareness
  end

  C->>WS: Binary Sync Update (message type 0)
  alt ws.role is viewer
    WS--xC: Dropped silently (server enforces read-only)
  else ws.role is editor / owner
    WS->>DM: syncProtocol.readSyncMessage()
    DM-->>C: Broadcast Sync Update to other sockets
    DM->>R: publish("room:" + roomId, update)
    DM->>DB: queueUpdate() -> flush after 2s -> compact at 200 rows
  end
```
