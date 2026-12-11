import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { roomsApi } from '../api/endpoints.js';
import { useAuth } from '../context/AuthContext.jsx';

export default function Dashboard() {
  const { user, logout } = useAuth();
  const nav = useNavigate();
  const [rooms, setRooms] = useState([]);
  const [title, setTitle] = useState('');
  const [language, setLanguage] = useState('javascript');
  const [token, setTokenInput] = useState('');
  const [error, setError] = useState('');

  const load = () => roomsApi.list().then((d) => setRooms(d.rooms)).catch((e) => setError(e.message));
  useEffect(() => { load(); }, []);

  const create = async (e) => {
    e.preventDefault();
    try { const { room } = await roomsApi.create({ title, language }); nav(`/room/${room.id}`); }
    catch (err) { setError(err.message); }
  };
  const join = async (e) => {
    e.preventDefault();
    try { const { room } = await roomsApi.join(token.trim()); nav(`/room/${room.id}`); }
    catch (err) { setError(err.message); }
  };

  return (
    <div className="page">
      <header className="bar">
        <h1>Collab Editor</h1>
        <span>{user.name} <button className="link" onClick={logout}>Log out</button></span>
      </header>
      {error && <p className="error">{error}</p>}
      <div className="row">
        <form className="card" onSubmit={create}>
          <h3>New room</h3>
          <input placeholder="Title" value={title} onChange={(e) => setTitle(e.target.value)} required />
          <select value={language} onChange={(e) => setLanguage(e.target.value)}>
            <option value="javascript">JavaScript</option>
            <option value="python">Python</option>
          </select>
          <button>Create</button>
        </form>
        <form className="card" onSubmit={join}>
          <h3>Join with invite token</h3>
          <input placeholder="Invite token" value={token} onChange={(e) => setTokenInput(e.target.value)} required />
          <button>Join</button>
        </form>
      </div>
      <h3>Your rooms</h3>
      <ul className="rooms">
        {rooms.map((r) => (
          <li key={r.id}>
            <Link to={`/room/${r.id}`}>{r.title}</Link>
            <small>{r.language} · {r.role}</small>
          </li>
        ))}
        {rooms.length === 0 && <li>No rooms yet.</li>}
      </ul>
    </div>
  );
}
