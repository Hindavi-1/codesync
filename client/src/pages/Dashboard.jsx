import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { roomsApi } from '../api/endpoints.js';
import { useAuth } from '../context/AuthContext.jsx';

const LANG_LABEL = { javascript: 'JS', python: 'PY' };
const ROLE_CLASS = { owner: 'chip-role-owner', editor: 'chip-role-editor', viewer: 'chip-role-viewer' };

export default function Dashboard() {
  const { user, logout } = useAuth();
  const nav = useNavigate();
  const [rooms, setRooms] = useState([]);
  const [title, setTitle] = useState('');
  const [language, setLanguage] = useState('javascript');
  const [token, setTokenInput] = useState('');
  const [error, setError] = useState('');
  const [creating, setCreating] = useState(false);

  const load = () => roomsApi.list().then((d) => setRooms(d.rooms)).catch((e) => setError(e.message));
  useEffect(() => { load(); }, []);

  const create = async (e) => {
    e.preventDefault();
    setError('');
    setCreating(true);
    try { const { room } = await roomsApi.create({ title, language }); nav(`/room/${room.id}`); }
    catch (err) { setError(err.message); setCreating(false); }
  };
  const join = async (e) => {
    e.preventDefault();
    setError('');
    try { const { room } = await roomsApi.join(token.trim().split('/').pop()); nav(`/room/${room.id}`); } // accepts a token or a full /join/<token> link
    catch (err) { setError(err.message); }
  };
  // Owner-only: delete a room and everything in it. Kept off the <Link> so the card stays clickable.
  const remove = async (e, id, title) => {
    e.preventDefault();
    e.stopPropagation();
    if (!window.confirm(`Delete "${title}"? This permanently removes the room for everyone.`)) return;
    setError('');
    try { await roomsApi.remove(id); setRooms((rs) => rs.filter((r) => r.id !== id)); }
    catch (err) { setError(err.message); }
  };

  const initials = (user?.name || '?').trim().charAt(0).toUpperCase();

  return (
    <div className="dash">
      <header className="topbar">
        <div className="brand">
          <div className="brand-logo">C</div>
          <span className="brand-name">CodeSync</span>
        </div>
        <div className="user-chip">
          <span className="avatar-lg" title={user?.name}>{initials}</span>
          <span className="muted" style={{ marginLeft: 0 }}>{user?.name}</span>
          <button className="ghost" onClick={logout}>Sign out</button>
        </div>
      </header>

      <div className="dash-body">
        <div className="dash-hero">
          <h2>Hi {user?.name?.split(' ')[0]} 👋</h2>
          <p>Start a new room or join a teammate's session.</p>
        </div>

        {error && (
          <div className="alert alert-error" role="alert" style={{ marginBottom: 20 }}>
            <span>⚠️</span>
            <span>{error}</span>
          </div>
        )}

        <div className="grid-2">
          <form className="card" onSubmit={create}>
            <div className="card-head">
              <span className="card-icon">＋</span>
              <div>
                <h3 className="card-title">New room</h3>
                <p className="card-sub">Spin up a fresh collaborative file.</p>
              </div>
            </div>
            <div className="field">
              <label htmlFor="room-title">Title</label>
              <input id="room-title" placeholder="e.g. Two-sum interview" value={title} onChange={(e) => setTitle(e.target.value)} required maxLength={120} />
            </div>
            <div className="field">
              <label htmlFor="room-lang">Language</label>
              <select id="room-lang" value={language} onChange={(e) => setLanguage(e.target.value)}>
                <option value="javascript">JavaScript</option>
                <option value="python">Python</option>
              </select>
            </div>
            <button className="primary btn-block" disabled={creating}>{creating ? 'Creating…' : 'Create room'}</button>
          </form>

          <form className="card" onSubmit={join}>
            <div className="card-head">
              <span className="card-icon">🔗</span>
              <div>
                <h3 className="card-title">Join a room</h3>
                <p className="card-sub">Paste an invite token or link.</p>
              </div>
            </div>
            <div className="field">
              <label htmlFor="room-token">Invite token or link</label>
              <input id="room-token" placeholder="Paste token or /join/<token> URL" value={token} onChange={(e) => setTokenInput(e.target.value)} required />
            </div>
            <button className="btn-block">Join room</button>
          </form>
        </div>

        <div className="section-head">
          <h3>Your rooms</h3>
          <span className="count">{rooms.length} {rooms.length === 1 ? 'room' : 'rooms'}</span>
        </div>

        {rooms.length === 0 ? (
          <div className="empty">
            <div className="empty-art">🗂️</div>
            <h4>No rooms yet</h4>
            <p>Create your first room above, then share its invite link with a teammate to start coding together.</p>
          </div>
        ) : (
          <div className="room-grid">
            {rooms.map((r) => (
              <Link key={r.id} to={`/room/${r.id}`} className="room-card">
                <div className="room-card-top">
                  <div className="room-thumb">{LANG_LABEL[r.language] || '{}'}</div>
                  <span className={`chip ${ROLE_CLASS[r.role] || ''}`}>{r.role}</span>
                </div>
                <div className="room-card-body">
                  <h4 title={r.title}>{r.title}</h4>
                  <span className={`chip chip-lang`}>{r.language}</span>
                </div>
                <div className="room-card-foot">
                  <span className="room-open">Open room →</span>
                  {r.role === 'owner' && (
                    <button type="button" className="room-del" title="Delete room" onClick={(e) => remove(e, r.id, r.title)}>Delete</button>
                  )}
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
