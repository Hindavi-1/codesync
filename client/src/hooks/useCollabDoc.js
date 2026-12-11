import { useEffect, useState } from 'react';
import * as Y from 'yjs';
import { WebsocketProvider } from 'y-websocket';
import { WS_URL, YTEXT_KEY } from '../lib/constants.js';
import { colorFor } from '../lib/colors.js';
import { getToken } from '../api/client.js';

/**
 * Connects to the sync server for one room.
 * Returns { ytext, awareness, undoManager, status, peers } (null until ready).
 */
export function useCollabDoc(roomId, user) {
  const [session, setSession] = useState(null);
  const [status, setStatus] = useState('connecting');
  const [peers, setPeers] = useState([]);

  useEffect(() => {
    if (!roomId || !user) return;
    const ydoc = new Y.Doc();
    // y-websocket builds  ws://host/ws/<roomId>?token=...
    const provider = new WebsocketProvider(WS_URL, roomId, ydoc, { params: { token: getToken() } });
    const ytext = ydoc.getText(YTEXT_KEY);
    const undoManager = new Y.UndoManager(ytext);

    const { color, colorLight } = colorFor(user.id);
    provider.awareness.setLocalStateField('user', { name: user.name, color, colorLight });

    const onStatus = ({ status: s }) => setStatus(s); // connecting | connected | disconnected
    const onAwareness = () => {
      const list = [];
      provider.awareness.getStates().forEach((s, clientId) => s.user && list.push({ clientId, ...s.user }));
      setPeers(list);
    };
    provider.on('status', onStatus);
    provider.awareness.on('change', onAwareness);

    setSession({ ytext, awareness: provider.awareness, undoManager });
    return () => {
      provider.awareness.off('change', onAwareness);
      provider.destroy();
      ydoc.destroy();
      setSession(null);
    };
  }, [roomId, user?.id, user?.name]);

  return { ...(session || {}), status, peers, ready: !!session };
}
