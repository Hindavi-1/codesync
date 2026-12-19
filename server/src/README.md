# `server/src/` - folder guide

**Purpose:** All backend source. Layering: routes -> controllers -> services -> models. `sync/` is separate (WebSocket).

## Already here (done)
- `index.js` (entry: builds the Express app inline, connects DB, attaches the WebSocket server, listens)

## Expected / TODO for TRAE
- Nothing new at this level; put new code in the sub-folders below. Keep `index.js` tiny.

> Keep this file updated when you add or finish things in this folder.
