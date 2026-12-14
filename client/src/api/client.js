// Tiny fetch wrapper. Token is kept in localStorage under "token".
// Local dev uses Vite's `/api` proxy; set VITE_API_URL when the client is hosted on a separate origin.
const API_BASE = (import.meta.env.VITE_API_URL || '/api').replace(/\/$/, '');

export const getToken = () => localStorage.getItem('token');
export const setToken = (t) => (t ? localStorage.setItem('token', t) : localStorage.removeItem('token'));

// Central 401 handling: an expired/invalid token anywhere logs the user out (AuthContext registers the handler,
// so <Protected> then redirects to /auth). Wrong-password responses from login/register are NOT session expiry.
let onUnauthorized = null;
export const setUnauthorizedHandler = (fn) => { onUnauthorized = fn; };
function handleUnauthorized(path, res) {
  if (res.status !== 401 || path.startsWith('/auth/login') || path.startsWith('/auth/register')) return;
  setToken(null);
  onUnauthorized?.();
}

export async function api(path, { method = 'GET', body } = {}) {
  const res = await fetch(`${API_BASE}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(getToken() ? { Authorization: `Bearer ${getToken()}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  handleUnauthorized(path, res);
  if (res.status === 204) return null;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

/**
 * POST and consume a Server-Sent Events response (fetch + ReadableStream, since EventSource is GET-only).
 * Calls onEvent(eventName, data) for each event; resolves when the stream ends.
 */
export async function apiStream(path, { body, onEvent, signal } = {}) {
  const res = await fetch(`${API_BASE}${path}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'text/event-stream',
      ...(getToken() ? { Authorization: `Bearer ${getToken()}` } : {}),
    },
    body: JSON.stringify(body || {}),
    signal,
  });
  handleUnauthorized(path, res);
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    let i;
    while ((i = buf.indexOf('\n\n')) !== -1) {
      const block = buf.slice(0, i);
      buf = buf.slice(i + 2);
      let event = 'message';
      let data = '';
      for (const line of block.split('\n')) {
        if (line.startsWith('event:')) event = line.slice(6).trim();
        else if (line.startsWith('data:')) data += line.slice(5).trim();
      }
      if (data) onEvent?.(event, JSON.parse(data));
    }
  }
}
