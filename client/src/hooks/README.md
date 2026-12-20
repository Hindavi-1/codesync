# hooks/
- `useCollabDoc.js` – creates Y.Doc + WebsocketProvider for a room, persisted to IndexedDB (offline reload); exposes `{ ydoc, awareness, files, getText, getUndo, addFile, renameFile, deleteFile, status, peers, ready }`; cleans up (DONE)
TODO: `useVersions`, `useRoom` data hooks if RoomPage grows.
