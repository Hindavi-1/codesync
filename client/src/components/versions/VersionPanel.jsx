import { useCallback, useEffect, useState } from 'react';
import * as versionsApi from '../../api/versions.js';

/** Lists snapshots; editors can save a new one, preview text, and restore. */
export default function VersionPanel({ roomId, canWrite }) {
  const [versions, setVersions] = useState([]);
  const [label, setLabel] = useState('');
  const [preview, setPreview] = useState(null);
  const [error, setError] = useState('');

  const refresh = useCallback(() => versionsApi.listVersions(roomId).then(setVersions).catch((e) => setError(e.message)), [roomId]);
  useEffect(() => { refresh(); }, [refresh]);

  const act = (fn) => async () => {
    setError('');
    try { await fn(); await refresh(); } catch (e) { setError(e.message); }
  };

  return (
    <section className="panel-body">
      {canWrite && (
        <div className="row">
          <input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Name this version" maxLength={100} />
          <button className="btn primary" onClick={act(async () => { await versionsApi.createVersion(roomId, label); setLabel(''); })}>
            Save version
          </button>
        </div>
      )}
      {error && <p className="error">{error}</p>}
      {versions.length === 0 && <p className="muted">No versions yet. Save one to create a restore point.</p>}
      <ul className="list">
        {versions.map((v) => (
          <li key={v._id}>
            <div>
              <strong>{v.label || 'Untitled'}</strong>
              <div className="muted small">{new Date(v.createdAt).toLocaleString()} - {v.kind}</div>
            </div>
            <div className="row">
              <button className="btn" onClick={() => versionsApi.getVersion(roomId, v._id).then(setPreview).catch((e) => setError(e.message))}>Preview</button>
              {canWrite && (
                <button className="btn" onClick={act(() => versionsApi.restoreVersion(roomId, v._id))}>Restore</button>
              )}
            </div>
          </li>
        ))}
      </ul>
      {preview && (
        <>
          <div className="row between"><strong>{preview.label || 'Untitled'}</strong><button className="btn" onClick={() => setPreview(null)}>Close</button></div>
          <pre className="output">{preview.text || '(empty)'}</pre>
        </>
      )}
    </section>
  );
}
