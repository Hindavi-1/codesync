import { http } from './http.js';

export const explainCode = (code, language) =>
  http('/ai/explain', { method: 'POST', body: { code, language } }).then((d) => d.explanation);
