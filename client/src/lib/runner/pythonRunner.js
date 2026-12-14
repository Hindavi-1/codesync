// Runs Python in the browser with Pyodide (https://pyodide.org) inside a Web Worker, so an infinite
// loop can be killed by terminating the worker. Same return shape as jsRunner: { logs, error }.
//
// - Pyodide is fetched from the CDN on the first run (a few MB) and the worker is then kept warm
//   so later runs are fast. The load has its own (long) timeout that is separate from the run timeout.
// - A timeout / output-limit hit terminates the worker; the next run starts a fresh one.
// - Top-level `await` works (runPythonAsync).
import { createOutput } from './output.js';

const PYODIDE_VERSION = '0.26.4';
const PYODIDE_BASE = `https://cdn.jsdelivr.net/pyodide/v${PYODIDE_VERSION}/full/`;
const LOAD_TIMEOUT_MS = 60000;

// Pyodide's default stdin calls window.prompt(), which does not exist in a Web Worker, so input()
// would crash. Replace builtins.input with a reader that pulls from lines sent with each run and
// echoes "prompt + value" (like a terminal). Installed once, when the worker loads Pyodide.
const PY_BOOTSTRAP = `
import builtins

_cs_in = []

def _cs_set(text):
    global _cs_in
    _cs_in = text.split(chr(10)) if text else []

def _cs_input(prompt=""):
    if prompt is not None and not isinstance(prompt, str):
        raise TypeError("input(): argument must be a string, not " + type(prompt).__name__)
    if not _cs_in:
        if prompt:
            print(prompt, end="")
        raise EOFError("EOF when reading a line")
    value = _cs_in.pop(0)
    print((prompt or "") + value)
    return value

builtins.input = _cs_input
`;

const WORKER_SRC = `
  let pyodide = null;
  let stdinLines = [];
  const post = (type, text) => postMessage({ type, text });
  onmessage = async (e) => {
    try {
      if (!pyodide) {
        importScripts(${JSON.stringify(PYODIDE_BASE + 'pyodide.js')});
        pyodide = await loadPyodide({ indexURL: ${JSON.stringify(PYODIDE_BASE)} });
        pyodide.setStdout({ batched: (s) => post('log', s) });
        pyodide.setStderr({ batched: (s) => post('log', 'error: ' + s) });
        // Fallback for code that reads sys.stdin directly (input() itself is handled below).
        pyodide.setStdin({ stdin: () => (stdinLines.length ? stdinLines.shift() : undefined) });
        pyodide.runPython(${JSON.stringify(PY_BOOTSTRAP)});
      }
      const job = typeof e.data === 'string' ? { code: e.data } : e.data;
      stdinLines = job.input ? String(job.input).split('\\n') : [];
      pyodide.globals.set('__cs_input', String(job.input || ''));
      pyodide.runPython('_cs_set(__cs_input)');
      // Multi-file program: lay every room file out under /project (creating folders as needed),
      // make it the working dir and an import root, so sibling modules and open() both work.
      if (Array.isArray(job.files) && job.files.length) {
        const root = '/project';
        try { pyodide.FS.rmdir(root, { recursive: true }); } catch (err) { /* first run: nothing to clear */ }
        pyodide.FS.mkdirTree(root);
        for (const f of job.files) {
          const parts = String(f.name || '').split('/').filter(Boolean);
          const base = parts.pop();
          if (!base) continue;
          const dir = root + (parts.length ? '/' + parts.join('/') : '');
          pyodide.FS.mkdirTree(dir);
          pyodide.FS.writeFile(dir + '/' + base, f.content == null ? '' : String(f.content));
        }
        pyodide.runPython("import os, sys; os.chdir('/project'); sys.path.insert(0, '/project')");
        if (job.entry) pyodide.globals.set('__file__', '/project/' + job.entry);
      }
      post('ready');
      await pyodide.runPythonAsync(job.code);
    } catch (err) {
      // PythonError.message holds the whole traceback; the last lines are the useful part.
      post('error', String(err && err.message ? err.message : err).trim().split('\\n').slice(-6).join('\\n'));
    }
    post('done');
  };
`;

let worker = null;
let workerUrl = null;

// Python tracebacks contain `File "<exec>", line N`. Frames are listed outermost-first, so the
// deepest (last) one points at the line the user actually wrote. Returns a 1-based line or null.
function lineFromTraceback(text) {
  const all = [...String(text).matchAll(/line (\d+)/g)];
  if (!all.length) return null;
  const line = Number(all[all.length - 1][1]);
  return line > 0 ? line : null;
}

function dropWorker() {
  if (worker) worker.terminate();
  if (workerUrl) URL.revokeObjectURL(workerUrl);
  worker = null;
  workerUrl = null;
}

function getWorker() {
  if (!worker) {
    workerUrl = URL.createObjectURL(new Blob([WORKER_SRC], { type: 'text/javascript' }));
    worker = new Worker(workerUrl);
  }
  return worker;
}

export function runPython(code, input = '', context = null, timeoutMs = 10000) {
  return new Promise((resolve) => {
    const w = getWorker();
    const out = createOutput();
    const { result } = out;
    let settled = false;
    let timer = setTimeout(() => stop(`Pyodide failed to load within ${LOAD_TIMEOUT_MS / 1000}s (offline?)`), LOAD_TIMEOUT_MS);

    function stop(error) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (error) { result.error = error; dropWorker(); } // kill: a stuck/looping worker is unusable
      resolve(result);
    }

    w.onmessage = ({ data }) => {
      if (settled) return;
      if (data.type === 'ready') { // Pyodide is loaded: from here on only the run itself is timed
        clearTimeout(timer);
        timer = setTimeout(() => stop(`Timed out after ${timeoutMs}ms`), timeoutMs);
      } else if (data.type === 'log') {
        if (!out.push(data.text)) { stop(null); dropWorker(); } // output limit: stop the program
      } else if (data.type === 'error') { result.error = data.text; result.errorLine = lineFromTraceback(data.text); }
      else if (data.type === 'done') stop(null);
    };
    w.onerror = (e) => stop(e.message || 'Python worker crashed');
    w.postMessage({ code, input, files: context?.files, entry: context?.entry });
  });
}
