import { env } from '../config/env.js';

// POST /api/rooms/:roomId/explain { code, language }
// The API key stays on the server. Non-streaming for simplicity.
export async function explainCode(req, res) {
  const { code, language } = req.body || {};
  if (!code || code.length > 8000) return res.status(400).json({ error: 'code required (max 8000 chars)' });
  if (!env.anthropicKey) return res.json({ explanation: 'AI disabled: set ANTHROPIC_API_KEY in server/.env' });

  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-api-key': env.anthropicKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: env.aiModel,
      max_tokens: 700,
      messages: [
        { role: 'user', content: `Explain this ${language || ''} code concisely for a developer:\n\n${code}` },
      ],
    }),
  });
  if (!r.ok) return res.status(502).json({ error: `LLM error ${r.status}` });
  const data = await r.json();
  const explanation = (data.content || []).map((b) => b.text || '').join('');
  res.json({ explanation });
}
