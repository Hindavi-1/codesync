import { useState } from 'react';
import { explainCode } from '../../api/ai.js';

/** "Explain this code": sends the selection (or the whole file) to the server, which calls the LLM. */
export default function ExplainPanel({ getSelectionOrAll, language }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function explain() {
    setBusy(true); setError(''); setText('');
    try { setText(await explainCode(getSelectionOrAll(), language)); }
    catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }

  return (
    <section className="panel-body">
      <p className="muted small">Select some code in the editor, or leave nothing selected to explain the whole file.</p>
      <button className="btn primary" onClick={explain} disabled={busy}>{busy ? 'Thinking...' : 'Explain this code'}</button>
      {error && <p className="error">{error}</p>}
      {text && <div className="explanation">{text}</div>}
    </section>
  );
}
