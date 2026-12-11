import { useEffect, useRef, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { roomsApi, aiApi } from '../api/endpoints.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useCollabDoc } from '../hooks/useCollabDoc.js';
import { runCode } from '../lib/runner/index.js';
import CollabEditor from '../components/Editor/CollabEditor.jsx';
import PresenceBar from '../components/Room/PresenceBar.jsx';
import VersionPanel from '../components/Room/VersionPanel.jsx';
import OutputPanel from '../components/Room/OutputPanel.jsx';

export default function RoomPage() {
  const { roomId } = useParams();
  const { user } = useAuth();
  const [room, setRoom] = useState(null);
  const [error, setError] = useState('');
  const [output, setOutput] = useState({ logs: [], error: null, ai: '' });
  const viewRef = useRef(null); // CodeMirror EditorView, set by CollabEditor

  useEffect(() => { roomsApi.get(roomId).then((d) => setRoom(d.room)).catch((e) => setError(e.message)); }, [roomId]);

  // Only connect once we know the user has access (REST check) – the WS also enforces it.
  const collab = useCollabDoc(room ? roomId : null, user);

  if (error) return <div className="center"><p className="error">{error}</p><Link to="/">Back</Link></div>;
  if (!room) return <p className="center">Loading…</p>;

  const canWrite = room.role === 'owner' || room.role === 'editor';
  const getCode = () => collab.ytext?.toString() || '';

  const run = async () => setOutput({ ...(await runCode(room.language, getCode())), ai: '' });
  const explain = async () => {
    const v = viewRef.current;
    const sel = v ? v.state.sliceDoc(v.state.selection.main.from, v.state.selection.main.to) : '';
    setOutput({ logs: [], error: null, ai: 'Thinking…' });
    try {
      const { explanation } = await aiApi.explain(roomId, sel || getCode(), room.language);
      setOutput({ logs: [], error: null, ai: explanation });
    } catch (e) { setOutput({ logs: [], error: e.message, ai: '' }); }
  };

  return (
    <div className="room">
      <header className="bar">
        <span><Link to="/">←</Link> <b>{room.title}</b> <small>{room.language} · you are {room.role}</small></span>
        <span className="actions">
          <PresenceBar peers={collab.peers} status={collab.status} />
          <button onClick={run}>▶ Run</button>
          <button onClick={explain}>✨ Explain</button>
          {room.shareToken && (
            <button title="Copy invite token" onClick={() => navigator.clipboard.writeText(room.shareToken)}>Copy invite</button>
          )}
        </span>
      </header>
      <div className="main">
        <div className="editor-col">
          {collab.ready
            ? <CollabEditor session={collab} language={room.language} readOnly={!canWrite} viewRef={viewRef} />
            : <p className="center">Connecting…</p>}
          <OutputPanel output={output} />
        </div>
        <VersionPanel roomId={roomId} canWrite={canWrite} />
      </div>
    </div>
  );
}
