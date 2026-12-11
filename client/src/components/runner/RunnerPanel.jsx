import { useState } from 'react';
import { runCode } from '../../lib/runner.js';

/** Runs the current editor contents in the browser and shows console output. Output is local (not shared). */
export default function RunnerPanel({ getCode, language }) {
  const [logs, setLogs] = useState([]);
  const [running, setRunning] = useState(false);

  async function run() {
    setRunning(true);
    setLogs(await runCode(language, getCode()));
    setRunning(false);
  }

  return (
    <section className="panel-body">
      <button className="btn primary" onClick={run} disabled={running}>
        {running ? 'Running...' : `Run ${language}`}
      </button>
      <pre className="output" aria-live="polite">
        {logs.length === 0 && <span className="muted">Output appears here.</span>}
        {logs.map((l, i) => (
          <div key={i} className={`log ${l.level}`}>{l.text}</div>
        ))}
      </pre>
    </section>
  );
}
