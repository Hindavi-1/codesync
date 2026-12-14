export const YTEXT_KEY = 'content'; // must equal server/src/config/constants.js
export const FILES_KEY = 'files'; // Y.Map of { id -> { name, language, order } }
export const WS_URL = import.meta.env.VITE_WS_URL || 'ws://localhost:4000/ws';

// Y.Text key for a file. The default file keeps the legacy 'content' key so rooms created
// before multi-file support keep working; other files use 'file:<id>'. Must mirror the server.
export function textKeyFor(fileId) {
  return !fileId || fileId === 'main' ? YTEXT_KEY : `file:${fileId}`;
}
