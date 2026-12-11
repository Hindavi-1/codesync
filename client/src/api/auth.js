import { http } from './http.js';

export const register = (payload) => http('/auth/register', { method: 'POST', body: payload });
export const login = (payload) => http('/auth/login', { method: 'POST', body: payload });
export const me = () => http('/auth/me');
