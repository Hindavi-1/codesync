# hooks/
- `useCollabDoc.js` – creates Y.Doc + WebsocketProvider for a room, persisted to IndexedDB (offline reload); exposes `{ ydoc, awareness, files, getText, getUndo, addFile, renameFile, deleteFile, status, peers, ready }`; cleans up (DONE)
- `useCall.js` – WebRTC voice/video for a room: full-mesh `RTCPeerConnection`s + a `/signal/<roomId>` WebSocket relay, joins only on demand; exposes `{ joined, localStream, screenStream, remotes, micOn, camOn, screenOn, error, join, leave, toggleMic, toggleCam, toggleScreen }` (DONE)
TODO: `useVersions`, `useRoom` data hooks if RoomPage grows.
