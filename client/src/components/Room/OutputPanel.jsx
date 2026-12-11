export default function OutputPanel({ output }) {
  const { logs, error, ai } = output;
  return (
    <pre className="output">
      {ai && <div className="ai">{ai}</div>}
      {logs.map((l, i) => <div key={i}>{l}</div>)}
      {error && <div className="error">{error}</div>}
      {!ai && !logs.length && !error && <span className="muted">Output appears here. Press ▶ Run or ✨ Explain.</span>}
    </pre>
  );
}
