// Executes JS in a throw-away Web Worker: no DOM, no cookies, killable on timeout.
const WORKER_SRC = `
  const fmt = (v) => { try { return typeof v === 'string' ? v : JSON.stringify(v) ?? String(v); } catch { return String(v); } };
  ['log','info','warn','error'].forEach((k) => {
    console[k] = (...a) => postMessage({ type: 'log', text: (k==='log'||k==='info' ? '' : k + ': ') + a.map(fmt).join(' ') });
  });
  onmessage = (e) => {
    try { (0, eval)(e.data); } catch (err) { postMessage({ type: 'error', text: String(err) }); }
    postMessage({ type: 'done' });
  };
`;

export function runJavaScript(code, timeoutMs = 5000) {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(new Blob([WORKER_SRC], { type: 'text/javascript' }));
    const worker = new Worker(url);
    const result = { logs: [], error: null };
    const finish = () => { worker.terminate(); URL.revokeObjectURL(url); resolve(result); };
    const timer = setTimeout(() => { result.error = `Timed out after ${timeoutMs}ms`; finish(); }, timeoutMs);

    worker.onmessage = ({ data }) => {
      if (data.type === 'log') result.logs.push(data.text);
      else if (data.type === 'error') result.error = data.text;
      else if (data.type === 'done') { clearTimeout(timer); finish(); }
    };
    worker.onerror = (e) => { result.error = e.message; clearTimeout(timer); finish(); };
    worker.postMessage(code);
  });
}
