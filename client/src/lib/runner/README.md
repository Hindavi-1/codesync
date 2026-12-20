# lib/runner/
Runs user code IN THE BROWSER (never on the server — security).
- `output.js`       – shared bounded output collector (500 lines / 50k chars max) (DONE)
- `jsRunner.js`     – Web Worker from a Blob, 5s timeout, top-level `await`, captures console.*, `prompt()` reads stdin (DONE)
- `pythonRunner.js` – Pyodide (CDN) inside a Web Worker, captures stdout/stderr, timeout kills worker (DONE)
- `index.js`        – `runCode(language, code, input, context)` dispatcher (DONE)

Return shape for every runner: `{ logs: string[], error: string | null }`
