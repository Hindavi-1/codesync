/**
 * Room roles, ordered by power. Shared by REST middleware and the WebSocket server.
 *  owner  - everything, incl. managing members and deleting the room
 *  editor - read + write the document
 *  viewer - read only (server drops their write messages)
 */
export const ROLES = ['viewer', 'editor', 'owner'];
export const canWrite = (role) => role === 'editor' || role === 'owner';
export const hasAtLeast = (role, min) => ROLES.indexOf(role) >= ROLES.indexOf(min);
