import Markdown from 'react-markdown';
import { Play, Sparkles } from 'lucide-react';

// output = { logs: string[], error: string | null, ai: string }.  `ai` is markdown (streamed from the server).
// react-markdown renders to React elements (no raw HTML), so LLM output cannot inject scripts.
export default function OutputPanel({ output, onClear }) {
  const { logs, error, ai } = output;
  const empty = !ai && !logs.length && !error;
  return (
    <div className="output">
      {!empty && onClear && <button className="link clear" onClick={onClear}>Clear</button>}
      {ai && <div className="ai"><Markdown>{ai}</Markdown></div>}
      {logs.map((l, i) => <div key={i}>{l}</div>)}
      {error && <div className="error">{error}</div>}
      {empty && <span className="muted">Output appears here. Press <Play size={12} /> Run or <Sparkles size={12} /> Explain.</span>}
    </div>
  );
}
