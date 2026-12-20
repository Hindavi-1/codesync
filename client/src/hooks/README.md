# hooks/
- `useCollabDoc.js` – creates Y.Doc + WebsocketProvider for a room, persisted to IndexedDB (offline reload); exposes `{ ydoc, awareness, files, getText, getUndo, addFile, renameFile, deleteFile, status, peers, ready }`; cleans up (DONE)
- `useCall.js` – WebRTC voice/video for a room: full-mesh `RTCPeerConnection`s + a `/signal/<roomId>` WebSocket relay; starts lazily on the first mic / camera / screen press and publishes a `call` awareness field; exposes `{ inCall, localStream, screenStream, remotes, micOn, camOn, screenOn, error, leave, toggleMic, toggleCam, toggleScreen }` (DONE)
TODO: `useVersions`, `useRoom` data hooks if RoomPage grows.
