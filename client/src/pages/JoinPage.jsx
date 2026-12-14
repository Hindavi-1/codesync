import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { roomsApi } from '../api/endpoints.js';

/** /join/:token - redeems an invite link, then opens the room. (Wrapped in <Protected> in App.jsx.) */
export default function JoinPage() {
  const { token } = useParams();
  const navigate = useNavigate();
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    roomsApi.join(token)
      .then(({ room }) => !cancelled && navigate(`/room/${room.id}`, { replace: true }))
      .catch((e) => !cancelled && setError(e.message));
    return () => { cancelled = true; };
  }, [token, navigate]);

  if (error) return <div className="center"><p className="error">{error}</p><Link to="/">Back</Link></div>;
  return <p className="center">Joining room…</p>;
}
