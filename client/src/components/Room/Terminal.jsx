import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { execute } from '../../lib/shell.js';

/**
 * An in-app terminal for the room. It is a *virtual* shell: commands are interpreted by
 * lib/shell.js against the room's shared files (nothing runs on the server), and it accepts both
 * Linux/macOS and PowerShell/CMD spellings so it feels the same on any machine.
 */
export default function Terminal({
  files, canWrite, language, userName,
  readText, addFile, writeText, renameFile, deleteFile,
  onOpen, onRun, onClose,
}) {
  const [lines, setLines] = useState([]); // { id, text, err }
  const [input, setInput] = useState('');
  const [history, setHistory] = useState([]);
  const [histIdx, setHistIdx] = useState(-1);
  const [, bump] = useState(0); // re-render the prompt after `cd` mutates state.cwd
  const stateRef = useRef({ cwd: '', dirs: new Set() });
  const scrollRef = useRef(null);
  const inputRef = useRef(null);
  const seq = useRef(0);

  const api = { files, canWrite, language, userName, readText, addFile, writeText, renameFile, deleteFile };

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [lines]);

  const push = (text, err) => setLines((prev) => [...prev, { id: (seq.current += 1), text, err }]);
  const ps1 = () => `${userName || 'you'}@codesync:${stateRef.current.cwd ? `/${stateRef.current.cwd}` : '/'}$`;

  const submit = () => {
    const raw = input;
    push(`${ps1()} ${raw}`, false);
    setInput('');
    if (raw.trim()) setHistory((h) => [...h, raw]);
    setHistIdx(-1);

    const res = execute(raw, stateRef.current, api);
    if (res.clear) { setLines([]); bump((n) => n + 1); return; }
    if (res.out?.length) res.out.forEach((l) => push(l, res.err));
    bump((n) => n + 1);
    if (res.open) onOpen?.(res.open);
    if (res.run !== undefined) onRun?.(res.run);
  };

  const onKey = (e) => {
    if (e.key === 'Enter') { e.preventDefault(); submit(); }
    else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHistIdx((i) => {
        const next = i < 0 ? history.length - 1 : Math.max(0, i - 1);
        setInput(history[next] ?? '');
        return next;
      });
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHistIdx((i) => {
        const next = i < 0 ? -1 : i + 1;
        if (next >= history.length) { setInput(''); return -1; }
        setInput(history[next] ?? '');
        return next;
      });
    }
  };

  return (
    <div className="terminal" onClick={() => inputRef.current?.focus()}>
      <div className="term-head">
        <span className="term-title">Terminal</span>
        <span className="term-hint">runs on this room's files · accepts Linux/macOS and PowerShell/CMD commands</span>
        <button className="term-x" title="Close terminal" onClick={(e) => { e.stopPropagation(); onClose?.(); }}><X size={14} /></button>
      </div>
      <div className="term-body" ref={scrollRef}>
        {!lines.length && (
          <div className="term-line muted">
            Type <b>help</b> for the command list. Try: <b>ls</b> · <b>cd src</b> · <b>cat main.py</b> · <b>tree</b> · <b>run</b>
          </div>
        )}
        {lines.map((l) => <div key={l.id} className={`term-line${l.err ? ' err' : ''}`}>{l.text}</div>)}
        <div className="term-prompt">
          <span className="term-ps1">{ps1()}</span>
          <input
            ref={inputRef}
            className="term-input"
            value={input}
            spellCheck={false}
            autoComplete="off"
            autoCapitalize="off"
            aria-label="Terminal input"
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={onKey}
          />
        </div>
      </div>
    </div>
  );
}
