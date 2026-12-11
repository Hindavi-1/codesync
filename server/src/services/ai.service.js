/**
 * "Explain this code" - calls the Anthropic Messages API from the SERVER so the key never
 * reaches the browser. Non-streaming for the basic version.
 * TODO (TRAE): stream the response (SSE) and pipe it to the client.
 */
import { env } from '../config/env.js';
import { HttpError } from '../utils/httpError.js';

const MAX_CODE_CHARS = 8000;

export async function explainCode({ code, language }) {
  if (!env.ai.apiKey) throw new HttpError(503, 'AI is not configured (set ANTHROPIC_API_KEY)');
  if (!code?.trim()) throw new HttpError(400, 'code is required');
  if (code.length > MAX_CODE_CHARS) throw new HttpError(413, `Select at most ${MAX_CODE_CHARS} characters`);

  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-api-key': env.ai.apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: env.ai.model,
      max_tokens: 700,
      system: 'You explain code to developers clearly and concisely. Use short paragraphs and mention bugs or edge cases you notice.',
      messages: [{ role: 'user', content: `Explain this ${language} code:\n\n${code}` }],
    }),
  });
  if (!res.ok) throw new HttpError(502, `AI provider error (${res.status})`);
  const data = await res.json();
  return data.content?.filter((b) => b.type === 'text').map((b) => b.text).join('\n') ?? '';
}
