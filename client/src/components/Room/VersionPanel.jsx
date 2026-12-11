import { useEffect, useState } from 'react';
import { versionsApi } from '../../api/endpoints.js';

export default function VersionPanel({ roomId, canWrite }) {
  const [versions, setVersions] = useState([]);
  const [preview, setPreview] = useState(null);
  const [label, setLabel] = useState('');

  const load = () => versionsApi.list(roomId).then((d) => setVersions(d.versions));
  useEffect(() => { load(); }, [roomId]);

  const save = async () => { await versionsApi.create(roomId, label || 'Snapshot'); setLabel(''); load(); };
  const show = async (v) => setPreview({ id: v._id, ...(await versionsApi.preview(roomId, v._id)) });
  const restore = async () => {
    if (!confirm('Restore this version? Current text will be replaced (as a new change).')) return;
    await versionsApi.restore(roomId, preview.id);
    setPreview(null);
  };

  return (
    <aside className="versions">
      <h4>Version history</h4>
      {canWrite && (
        <div className="row">
          <input placeholder="Label" value={label} onChange={(e) => setLabel(e.target.value)} />
          <button onClick={save}>Save</button>
        </div>
      )}
      <ul>
        {versions.map((v) => (
          <li key={v._id} onClick={() => show(v)}>
            {v.label}<small>{new Date(v.createdAt).toLocaleString()}</small>
          </li>
        ))}
      </ul>
      {preview && (
        <div className="preview">
          <pre>{preview.text}</pre>
          {canWrite && <button onClick={restore}>Restore</button>}
          <button className="link" onClick={() => setPreview(null)}>Close</button>
        </div>
      )}
    </aside>
  );
}
