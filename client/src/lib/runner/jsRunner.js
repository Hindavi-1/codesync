// Executes JS in a throw-away Web Worker: no DOM, no cookies, killable on timeout.
// - top-level `await` works (code is run as the body of an async function)
// - `prompt()` reads from the lines supplied for this run (browsers block a real prompt() in workers)
// - output is capped (see output.js); hitting the cap stops the worker
import { createOutput } from './output.js';

const WORKER_SRC = `
  const fmt = (v) => { try { return typeof v === 'string' ? v : JSON.stringify(v) ?? String(v); } catch { return String(v); } };
  ['log','info','warn','error'].forEach((k) => {
    console[k] = (...a) => postMessage({ type: 'log', text: (k==='log'||k==='info' ? '' : k + ': ') + a.map(fmt).join(' ') });
  });
  // stdin: prompt() pulls from the lines sent with this run and echoes "prompt + value" (like a terminal).
  let __stdin = [];
  let __stdinAt = 0;
  globalThis.prompt = (message) => {
    const value = __stdinAt < __stdin.length ? __stdin[__stdinAt++] : '';
    if (message != null && String(message).length) console.log(String(message) + value);
    return value;
  };
  const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
  addEventListener('unhandledrejection', (e) => postMessage({ type: 'error', text: 'Unhandled promise rejection: ' + String(e.reason) }));
  onmessage = async (e) => {
    const job = typeof e.data === 'string' ? { code: e.data } : e.data;
    __stdin = job.input ? String(job.input).split('\\n') : [];
    __stdinAt = 0;
    try { await new AsyncFunction(job.code)(); } catch (err) { postMessage({ type: 'error', text: String(err), stack: err && err.stack }); }
    postMessage({ type: 'done' });
  };
`;

// V8 stack frames read "at <anonymous>:LINE:COL". The user code runs as the body of an async function,
// so its line N sits two lines below the top of the generated function. Returns a 1-based source line,
// or null when we cannot attribute the error to a specific line (e.g. syntax errors).
function lineFromStack(stack, message) {
  if (!stack || /SyntaxError/.test(message)) return null;
  const m = /<anonymous>:(\d+):(\d+)/.exec(stack);
  if (!m) return null;
  const line = Number(m[1]) - 2;
  return line > 0 ? line : null;
}

export function runJavaScript(code, input = '', timeoutMs = 5000) {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(new Blob([WORKER_SRC], { type: 'text/javascript' }));
    const worker = new Worker(url);
    const out = createOutput();
    const { result } = out;
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      worker.terminate();
      URL.revokeObjectURL(url);
      resolve(result);
    };
    const timer = setTimeout(() => { result.error = `Timed out after ${timeoutMs}ms`; finish(); }, timeoutMs);

    worker.onmessage = ({ data }) => {
      if (data.type === 'log') { if (!out.push(data.text)) finish(); }
      else if (data.type === 'error') { result.error = data.text; result.errorLine = lineFromStack(data.stack, data.text); }
      else if (data.type === 'done') finish();
    };
    worker.onerror = (e) => { result.error = e.message; finish(); };
    worker.postMessage({ code, input });
  });
}
