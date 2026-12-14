import * as Y from 'yjs';

// Shared Y.Map keys inside a room's Y.Doc (persisted/synced like any other Yjs type).
export const COMMENTS_KEY = 'comments';
export const AUTHORS_KEY = 'lineAuthors';

const uid = () => (crypto.randomUUID?.() || `${Date.now()}${Math.random()}`).replace(/-/g, '').slice(0, 10);

/** A Yjs relative position for `index` that stays anchored just before the char (survives edits above it). */
export const anchorAt = (ytext, index) =>
  Y.relativePositionToJSON(Y.createRelativePositionFromTypeIndex(ytext, index, -1));

/** Resolve a stored anchor back to an absolute index, or null if its position no longer exists. */
export function resolveAnchor(ydoc, rel) {
  if (!rel) return null;
  const abs = Y.createAbsolutePositionFromRelativePosition(Y.createRelativePositionFromJSON(rel), ydoc);
  return abs ? abs.index : null;
}

export function addComment(commentsMap, { anchor, text, author, file }) {
  const id = uid();
  commentsMap.set(id, { p: anchor, text, u: author.id, n: author.name, c: author.color, t: Date.now(), resolved: false, f: file });
  return id;
}

export function setCommentResolved(commentsMap, id, resolved) {
  const c = commentsMap.get(id);
  if (c) commentsMap.set(id, { ...c, resolved });
}

export const deleteComment = (commentsMap, id) => commentsMap.delete(id);
