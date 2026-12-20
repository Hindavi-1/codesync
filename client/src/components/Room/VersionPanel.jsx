import { useEffect, useRef, useState } from 'react';
import { diffLines } from 'diff';
import { RefreshCw } from 'lucide-react';
import { versionsApi } from '../../api/endpoints.js';

/** Line diff from the old (version) text to the new (current) text: green = added since, red = removed since. */
function DiffView({ oldText, newText }) {
  const parts = diffLines(oldText, newText);
  if (!parts.some((p) => p.added || p.removed)) return <p className="muted">Identical to the current text.</p>;
  return (
    <pre className="diff">
      {parts.map((p, i) => (
        <span key={i} className={p.added ? 'diff-add' : p.removed ? 'diff-del' : 'diff-same'}>
          {p.value.replace(/\n$/, '').split('\n').map((line) => `${p.added ? '+' : p.removed ? '-' : ' '} ${line}\n`).join('')}
        </span>
      ))}
    </pre>
  );
}

// getCurrentText: () => string, the live editor text (used for the diff view).
// fileId: which file's text the preview/restore targets.
// saveSignal: bump it (e.g. from the command palette / Ctrl+S) to request a snapshot.
export default function VersionPanel({ roomId, canWrite, getCurrentText, saveSignal = 0, fileId = 'main' }) {
  const [versions, setVersions] = useState([]);
  const [preview, setPreview] = useState(null);
  const [view, setView] = useState('diff'); // 'diff' (version -> current) | 'text'
  const [label, setLabel] = useState('');

  const load = () => versionsApi.list(roomId).then((d) => setVersions(d.versions));
  useEffect(() => { load(); }, [roomId]);

  const save = async () => { await versionsApi.create(roomId, label || 'Snapshot'); setLabel(''); load(); };
  const show = async (v) => setPreview({ id: v._id, current: getCurrentText?.() ?? '', ...(await versionsApi.preview(roomId, v._id, fileId)) });
  const restore = async () => {
    if (!confirm('Restore this version? Current text will be replaced (as a new change).')) return;
    await versionsApi.restore(roomId, preview.id, fileId);
    setPreview(null);
  };

  // External save requests (command palette / Ctrl+S). Skips the initial mount.
  const firstRun = useRef(true);
  useEffect(() => {
    if (firstRun.current) { firstRun.current = false; return; }
    if (canWrite) save();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saveSignal]);

  return (
    <aside className="versions">
      <h4>Version history</h4>
      {canWrite && (
        <div className="row">
          <input placeholder="Label" value={label} onChange={(e) => setLabel(e.target.value)} />
          <button onClick={save}>Save</button>
          <button className="link" title="Refresh list (auto-snapshots appear here)" onClick={load}><RefreshCw size={13} /></button>
        </div>
      )}
      <ul>
        {versions.map((v) => (
          <li key={v._id} onClick={() => show(v)}>
            {v.kind === 'auto' && <small className="badge">auto</small>}{v.label}<small>{new Date(v.createdAt).toLocaleString()}</small>
          </li>
        ))}
      </ul>
      {preview && (
        <div className="preview">
          <div className="row">
            <button className="link" disabled={view === 'diff'} onClick={() => setView('diff')}>Diff vs current</button>
            <button className="link" disabled={view === 'text'} onClick={() => setView('text')}>Version text</button>
          </div>
          {view === 'diff'
            ? <DiffView oldText={preview.text} newText={preview.current} />
            : <pre>{preview.text}</pre>}
          {canWrite && <button onClick={restore}>Restore</button>}
          <button className="link" onClick={() => setPreview(null)}>Close</button>
        </div>
      )}
    </aside>
  );
}
