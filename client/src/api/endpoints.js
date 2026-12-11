import { api } from './client.js';

export const authApi = {
  register: (b) => api('/auth/register', { method: 'POST', body: b }),
  login: (b) => api('/auth/login', { method: 'POST', body: b }),
  me: () => api('/auth/me'),
};

export const roomsApi = {
  list: () => api('/rooms'),
  create: (b) => api('/rooms', { method: 'POST', body: b }),
  get: (id) => api(`/rooms/${id}`),
  remove: (id) => api(`/rooms/${id}`, { method: 'DELETE' }),
  join: (shareToken) => api('/rooms/join', { method: 'POST', body: { shareToken } }),
  updateShare: (id, b) => api(`/rooms/${id}/share`, { method: 'PATCH', body: b }),
};

export const versionsApi = {
  list: (id) => api(`/rooms/${id}/versions`),
  create: (id, label) => api(`/rooms/${id}/versions`, { method: 'POST', body: { label } }),
  preview: (id, vid) => api(`/rooms/${id}/versions/${vid}`),
  restore: (id, vid) => api(`/rooms/${id}/versions/${vid}/restore`, { method: 'POST' }),
};

export const aiApi = {
  explain: (id, code, language) => api(`/rooms/${id}/explain`, { method: 'POST', body: { code, language } }),
};
