/**
 * In-browser code runner. Code NEVER runs on the server.
 *
 * JavaScript: executed inside a throw-away Web Worker. A worker has no DOM and no access to
 *             the page's cookies/localStorage, and we can terminate() it on timeout (infinite loops).
 *             NOTE: workers can still call fetch(); acceptable for a learning project, but
 *             TODO (TRAE) harden: load the worker from a sandboxed iframe / CSP connect-src 'none'.
 * Python:     TODO (TRAE) implement with Pyodide in a worker (see runner/README.md).
 */
const WORKER_SOURCE = `
  const fmt = (v) => { if (typeof v === 'string') return v; try { return JSON.stringify(v, null, 2) ?? String(v); } catch { return String(v); } };
  const send = (level) => (...args) => postMessage({ type: 'log', level, text: args.map(fmt).join(' ') });
  self.console = { log: send('log'), info: send('log'), warn: send('warn'), error: send('error') };
  const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
  onmessage = async (e) => {
    try { await new AsyncFunction(e.data)(); }
    catch (err) { postMessage({ type: 'log', level: 'error', text: String(err && err.stack || err) }); }
    postMessage({ type: 'done' });
  };
`;

/** @returns {Promise<{level:string,text:string}[]>} */
export function runJavaScript(code, { timeoutMs = 3000 } = {}) {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(new Blob([WORKER_SOURCE], { type: 'text/javascript' }));
    const worker = new Worker(url);
    const logs = [];
    const finish = () => {
      worker.terminate();
      URL.revokeObjectURL(url);
      resolve(logs);
    };
    const timer = setTimeout(() => {
      logs.push({ level: 'error', text: `Stopped: exceeded ${timeoutMs} ms` });
      finish();
    }, timeoutMs);
    worker.onmessage = ({ data }) => {
      if (data.type === 'log') logs.push({ level: data.level, text: data.text });
      if (data.type === 'done') {
        clearTimeout(timer);
        finish();
      }
    };
    worker.onerror = (e) => {
      logs.push({ level: 'error', text: e.message });
      clearTimeout(timer);
      finish();
    };
    worker.postMessage(code);
  });
}

export async function runPython() {
  // TODO (TRAE): load Pyodide lazily in a worker, capture stdout/stderr, enforce a timeout.
  return [{ level: 'error', text: 'Python runner not implemented yet (see client/src/components/runner/README.md).' }];
}

export const runCode = (language, code) => (language === 'python' ? runPython(code) : runJavaScript(code));
