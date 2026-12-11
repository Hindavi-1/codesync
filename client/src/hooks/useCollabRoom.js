import { useEffect, useState } from 'react';
import * as Y from 'yjs';
import { WebsocketProvider } from 'y-websocket';
import { WS_URL, YTEXT_NAME } from '../lib/constants.js';
import { colorForUser } from '../lib/colors.js';

/**
 * Connects to a room and returns everything the editor + presence UI need.
 *
 *   status: 'connecting' | 'connected' | 'disconnected'
 *   peers:  [{ clientId, name, color, isMe }]
 *
 * Offline edits are kept in the Y.Doc and merged automatically when the socket reconnects.
 * TODO (TRAE): add y-indexeddb so edits also survive a page refresh while offline.
 */
export function useCollabRoom({ roomId, token, user }) {
  const [session, setSession] = useState(null); // { ytext, awareness }
  const [status, setStatus] = useState('connecting');
  const [peers, setPeers] = useState([]);

  useEffect(() => {
    if (!roomId || !token || !user) return undefined;

    const ydoc = new Y.Doc();
    const provider = new WebsocketProvider(WS_URL, roomId, ydoc, { params: { token } });
    const { awareness } = provider;
    awareness.setLocalStateField('user', { name: user.name, ...colorForUser(user.id) });

    const onStatus = ({ status: s }) => setStatus(s);
    const onPeers = () => {
      const list = [];
      awareness.getStates().forEach((state, clientId) => {
        if (state.user) list.push({ clientId, ...state.user, isMe: clientId === awareness.clientID });
      });
      setPeers(list);
    };
    provider.on('status', onStatus);
    awareness.on('change', onPeers);
    onPeers();
    setSession({ ytext: ydoc.getText(YTEXT_NAME), awareness });

    return () => {
      provider.off('status', onStatus);
      awareness.off('change', onPeers);
      provider.destroy();
      ydoc.destroy();
      setSession(null);
      setPeers([]);
      setStatus('connecting');
    };
  }, [roomId, token, user?.id, user?.name]); // eslint-disable-line react-hooks/exhaustive-deps

  return { ...session, status, peers };
}
