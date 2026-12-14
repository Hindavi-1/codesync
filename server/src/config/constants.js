// Roles ordered by power. Use hasRole(actual, required) for checks.
export const ROLES = Object.freeze({ VIEWER: 'viewer', EDITOR: 'editor', OWNER: 'owner' });
const RANK = { viewer: 1, editor: 2, owner: 3 };

export function hasRole(actual, required) {
  return (RANK[actual] || 0) >= (RANK[required] || 99);
}

// Name of the shared Y.Text inside every room's Y.Doc.
// MUST match client/src/lib/constants.js
export const YTEXT_KEY = 'content';

// Name of the Y.Map holding a room's file list ({ id -> { name, language, order } }).
// MUST match client/src/lib/constants.js
export const FILES_KEY = 'files';

// The Y.Text key for a file. The default file keeps the legacy 'content' key so
// rooms created before multi-file support keep working; other files use 'file:<id>'.
// MUST match client/src/lib/constants.js
export function textKeyFor(fileId) {
  return !fileId || fileId === 'main' ? YTEXT_KEY : `file:${fileId}`;
}

// Compact (merge) stored updates once a room has more than this many rows.
export const COMPACT_THRESHOLD = 200;
// Delay before buffered Yjs updates are written to MongoDB.
export const PERSIST_DEBOUNCE_MS = 2000;
// Auto-snapshots (see services/snapshot.service.js): keep this many per room.
export const MAX_AUTO_SNAPSHOTS = 20;
