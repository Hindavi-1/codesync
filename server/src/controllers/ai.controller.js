import { env } from '../config/env.js';

const MAX_CODE_CHARS = 8000;

const buildBody = (code, language, task, stream, selection) => {
  const lang = language || '';
  const prompt = task === 'refactor'
    // Returns code only: the client diffs it against the current file and lets the user accept/reject.
    // With a selection the whole file is sent as context but only the marked region is rewritten,
    // so the model keeps imports/helpers in view without duplicating them.
    ? (selection
        ? `Refactor the marked region of this ${lang} file for clarity and correctness, preserving its behaviour. Use the rest of the file only as context — do NOT repeat it, and do NOT reference or invent code that is not already there. Reply with ONLY the refactored replacement for the marked region — no explanation, no markdown fences.`
        : `Refactor this ${lang} code for clarity and correctness, preserving its behaviour. Reply with ONLY the complete refactored code — no explanation, no markdown fences.`)
    : task === 'comment'
      ? `Add concise, helpful comments to this ${lang} code and return the fully commented code in a single fenced block.`
      : task === 'complete'
        // Inline ghost text: continue the code at the cursor. Reply with code only.
        ? `You are completing ${lang} code. The text ends exactly at the cursor. Reply with ONLY the code to insert at the cursor (no explanation, no markdown fences, no repetition of existing code). If nothing sensible to add, reply with an empty string.`
        : `Explain this ${lang} code concisely for a developer. Use markdown.`;
  const max_tokens = task === 'complete' ? 160 : 700;
  const content = (task === 'refactor' && selection)
    ? `${prompt}\n\nFull file:\n${code}\n\nRegion to refactor (replace exactly this):\n${selection}`
    : `${prompt}\n\n${code}`;
  return JSON.stringify({
    model: env.aiModel,
    max_tokens,
    stream,
    messages: [{ role: 'user', content }],
  });
};

const groqFetch = (body, signal) =>
  fetch(`${env.groqBaseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(env.groqKey ? { Authorization: `Bearer ${env.groqKey}` } : {}),
    },
    body,
    signal,
  });

const isLocalUpstream = () => /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?/i.test(env.groqBaseUrl);

// One Server-Sent Event: `event: <name>\ndata: <json>\n\n`
const sse = (res, event, data) => res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);

// POST /api/rooms/:roomId/explain { code, language }
// The API key stays on the server.
//  - Accept: text/event-stream -> streamed as SSE:  event "token" {text}, then "done" {} (or "error" {error})
//  - otherwise                 -> the whole explanation as JSON { explanation }  (non-streaming fallback)
export async function explainCode(req, res) {
  const { code, language, task, selection } = req.body || {};
  if (!code || code.length > MAX_CODE_CHARS) return res.status(400).json({ error: `code required (max ${MAX_CODE_CHARS} chars)` });

  const wantsStream = String(req.headers.accept || '').includes('text/event-stream');

  if (!env.groqKey && !isLocalUpstream()) {
    const msg = 'AI disabled: set GROQ_API_KEY in server/.env';
    if (!wantsStream) return res.json({ explanation: msg });
    res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
    sse(res, 'token', { text: msg });
    sse(res, 'done', {});
    return res.end();
  }

  if (!wantsStream) {
    const r = await groqFetch(buildBody(code, language, task, false, selection));
    if (!r.ok) return res.status(502).json({ error: `LLM error ${r.status}` });
    const data = await r.json();
    return res.json({ explanation: data.choices?.[0]?.message?.content || '' });
  }

  // ---- streaming ----
  const abort = new AbortController();
  res.on('close', () => { if (!res.writableEnded) abort.abort(); }); // client went away: stop paying for tokens

  let upstream;
  try {
    upstream = await groqFetch(buildBody(code, language, task, true, selection), abort.signal);
  } catch {
    return res.status(502).json({ error: 'Could not reach Groq API' });
  }
  if (!upstream.ok) return res.status(502).json({ error: `LLM error ${upstream.status}` }); // still plain JSON: headers not sent yet

  res.set({
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no', // tell nginx-style proxies (Render, etc.) not to buffer the stream
  });
  res.flushHeaders();

  try {
    // Groq streams OpenAI-compatible SSE lines (`data: {...}` / `data: [DONE]`); forward text deltas.
    const decoder = new TextDecoder();
    let buf = '';
    for await (const chunk of upstream.body) {
      buf += decoder.decode(chunk, { stream: true });
      let i;
      while ((i = buf.indexOf('\n')) !== -1) {
        const line = buf.slice(0, i).trim();
        buf = buf.slice(i + 1);
        if (!line.startsWith('data:')) continue;
        const payload = line.slice(5).trim();
        if (!payload || payload === '[DONE]') continue;
        let evt;
        try { evt = JSON.parse(payload); } catch { continue; }
        const text = evt.choices?.[0]?.delta?.content;
        if (text) sse(res, 'token', { text });
        else if (evt.error) sse(res, 'error', { error: evt.error.message || 'LLM error' });
      }
    }
    sse(res, 'done', {});
  } catch {
    if (!abort.signal.aborted) sse(res, 'error', { error: 'Stream interrupted' });
  }
  res.end();
}
