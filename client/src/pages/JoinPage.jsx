import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import * as roomsApi from '../api/rooms.js';

/** /join/:token - redeems an invite link, then opens the room. */
export default function JoinPage() {
  const { token } = useParams();
  const navigate = useNavigate();
  const [error, setError] = useState('');

  useEffect(() => {
    roomsApi.joinRoom(token).then(({ roomId }) => navigate(`/rooms/${roomId}`, { replace: true })).catch((e) => setError(e.message));
  }, [token, navigate]);

  return <p className="center-note">{error || 'Joining room...'}</p>;
}
