import { api, apiStream } from './client.js';

export const authApi = {
  register: (b) => api('/auth/register', { method: 'POST', body: b }),
  login: (b) => api('/auth/login', { method: 'POST', body: b }),
  me: () => api('/auth/me'),
  // Bumps the user's token version server-side, revoking every token they hold.
  logout: () => api('/auth/logout', { method: 'POST' }),
};

export const roomsApi = {
  list: () => api('/rooms'),
  create: (b) => api('/rooms', { method: 'POST', body: b }),
  get: (id) => api(`/rooms/${id}`),
  remove: (id) => api(`/rooms/${id}`, { method: 'DELETE' }),
  join: (shareToken) => api('/rooms/join', { method: 'POST', body: { shareToken } }),
  updateShare: (id, b) => api(`/rooms/${id}/share`, { method: 'PATCH', body: b }),
  members: (id) => api(`/rooms/${id}/members`),
  setMemberRole: (id, userId, role) => api(`/rooms/${id}/members/${userId}`, { method: 'PATCH', body: { role } }),
  removeMember: (id, userId) => api(`/rooms/${id}/members/${userId}`, { method: 'DELETE' }),
};

export const versionsApi = {
  list: (id) => api(`/rooms/${id}/versions`),
  create: (id, label) => api(`/rooms/${id}/versions`, { method: 'POST', body: { label } }),
  preview: (id, vid, fileId) => api(`/rooms/${id}/versions/${vid}?fileId=${encodeURIComponent(fileId || 'main')}`),
  restore: (id, vid, fileId) => api(`/rooms/${id}/versions/${vid}/restore`, { method: 'POST', body: { fileId } }),
};

export const aiApi = {
  // task: 'explain' (default) | 'refactor' | 'comment'
  // For 'refactor', pass the whole file as `code` and the selected region as `selection` (optional):
  // the model gets full-file context but returns only the rewritten selection.
  explain: (id, code, language, task, selection) => api(`/rooms/${id}/explain`, { method: 'POST', body: { code, language, task, selection } }),
  // Streams the answer: onToken(text) is called for each chunk. Pass an AbortSignal to cancel.
  explainStream: (id, code, language, onToken, signal, task) =>
    apiStream(`/rooms/${id}/explain`, {
      body: { code, language, task },
      signal,
      onEvent: (event, data) => {
        if (event === 'token') onToken(data.text);
        else if (event === 'error') throw new Error(data.error);
      },
    }),
};
