# lib/runner/
Runs user code IN THE BROWSER (never on the server — security).
- `jsRunner.js`     – Web Worker from a Blob, 5s timeout, captures console.* (DONE)
- `pythonRunner.js` – STUB. TODO(TRAE): load Pyodide (CDN) inside a worker, capture stdout/stderr, same return shape.
- `index.js`        – `runCode(language, code)` dispatcher (DONE)

Return shape for every runner: `{ logs: string[], error: string | null }`
Ideas: support `await` at top-level, limit output length, stop button.
