import { http } from './http.js';

export const listRooms = () => http('/rooms').then((d) => d.rooms);
export const createRoom = (payload) => http('/rooms', { method: 'POST', body: payload }).then((d) => d.room);
export const getRoom = (id) => http(`/rooms/${id}`).then((d) => d.room);
export const joinRoom = (shareToken) => http('/rooms/join', { method: 'POST', body: { shareToken } });
export const deleteRoom = (id) => http(`/rooms/${id}`, { method: 'DELETE' });
export const setMemberRole = (id, userId, role) =>
  http(`/rooms/${id}/members/${userId}`, { method: 'PATCH', body: { role } });
export const removeMember = (id, userId) => http(`/rooms/${id}/members/${userId}`, { method: 'DELETE' });
