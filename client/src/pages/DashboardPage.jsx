import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import * as roomsApi from '../api/rooms.js';
import { LANGUAGES } from '../lib/constants.js';

export default function DashboardPage() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [rooms, setRooms] = useState([]);
  const [form, setForm] = useState({ title: '', language: 'javascript' });
  const [error, setError] = useState('');

  useEffect(() => { roomsApi.listRooms().then(setRooms).catch((e) => setError(e.message)); }, []);

  async function create(e) {
    e.preventDefault();
    try { navigate(`/rooms/${(await roomsApi.createRoom(form)).id}`); }
    catch (err) { setError(err.message); }
  }

  return (
    <main className="page">
      <header className="topbar">
        <h1>Your rooms</h1>
        <div className="row"><span className="muted">{user.name}</span><button className="btn" onClick={logout}>Sign out</button></div>
      </header>
      <form className="row" onSubmit={create}>
        <input placeholder="Room title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required maxLength={80} />
        <select value={form.language} onChange={(e) => setForm({ ...form, language: e.target.value })}>
          {LANGUAGES.map((l) => <option key={l}>{l}</option>)}
        </select>
        <button className="btn primary">Create room</button>
      </form>
      {error && <p className="error">{error}</p>}
      {rooms.length === 0 && <p className="muted">No rooms yet. Create one, then share its invite link.</p>}
      <ul className="list">
        {rooms.map((r) => (
          <li key={r.id}>
            <Link to={`/rooms/${r.id}`}>{r.title}</Link>
            <span className="muted small">{r.language} - {r.role}</span>
          </li>
        ))}
      </ul>
    </main>
  );
}
