import { http } from './http.js';

export const listVersions = (roomId) => http(`/rooms/${roomId}/versions`).then((d) => d.versions);
export const getVersion = (roomId, id) => http(`/rooms/${roomId}/versions/${id}`).then((d) => d.version);
export const createVersion = (roomId, label) =>
  http(`/rooms/${roomId}/versions`, { method: 'POST', body: { label } }).then((d) => d.version);
export const restoreVersion = (roomId, id) => http(`/rooms/${roomId}/versions/${id}/restore`, { method: 'POST' });
