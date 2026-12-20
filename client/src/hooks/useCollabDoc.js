import { useEffect, useRef, useState } from 'react';
import * as Y from 'yjs';
import { WebsocketProvider } from 'y-websocket';
import { IndexeddbPersistence } from 'y-indexeddb';
import { WS_URL, FILES_KEY, textKeyFor } from '../lib/constants.js';
import { colorFor } from '../lib/colors.js';
import { getToken } from '../api/client.js';

// Must match server/src/sync/docManager.js
const CLOSE_ROLE_CHANGED = 4001;
const CLOSE_REMOVED = 4003;
const CLOSE_ROOM_DELETED = 4004;

const EXT = { python: 'py', javascript: 'js' };
const defaultName = (language) => `main.${EXT[language] || 'txt'}`;
const newId = () => (crypto.randomUUID?.() || `${Date.now()}${Math.random()}`).replace(/-/g, '').slice(0, 8);

/**
 * Connects to the sync server for one room and exposes its files.
 * The document is also persisted to IndexedDB, so a reload restores the room offline and re-syncs later.
 * Returns { ydoc, awareness, files, getText, getUndo, addFile, renameFile, deleteFile, status, peers, ready }.
 * `files` is the room's shared file list; content for each file is a separate Y.Text.
 * Optional callbacks: onRoleChanged() / onRemoved() fire when the owner changes or revokes our access;
 * onDeleted() fires when the room itself is deleted.
 */
export function useCollabDoc(roomId, user, { onRoleChanged, onRemoved, onDeleted, defaultLanguage } = {}) {
  const handlers = useRef({});
  handlers.current = { onRoleChanged, onRemoved, onDeleted, defaultLanguage }; // always call the latest without reconnecting
  const [session, setSession] = useState(null);
  const [files, setFiles] = useState([]);
  const [status, setStatus] = useState('connecting');
  const [peers, setPeers] = useState([]);

  useEffect(() => {
    if (!roomId || !user) return;
    const ydoc = new Y.Doc();
    // Offline persistence: every update is mirrored to IndexedDB under the room's id, so a reload
    // (even with no network) restores the room from local storage and re-syncs once the socket is back.
    const persistence = new IndexeddbPersistence(`codesync:${roomId}`, ydoc);
    // The JWT is sent as a WebSocket subprotocol (`Sec-WebSocket-Protocol: bearer, <token>`) instead of a
    // URL query param, so it never ends up in proxy/access logs. y-websocket builds ws://host/ws/<roomId>.
    // Must be a constructible function: y-websocket calls `new WebSocketPolyfill(url, protocols)`.
    function wsWithAuth(url) {
      return new WebSocket(url, ['bearer', getToken()]);
    }
    const provider = new WebsocketProvider(WS_URL, roomId, ydoc, { WebSocketPolyfill: wsWithAuth });
    const filesMap = ydoc.getMap(FILES_KEY);

    // Lazy per-file text + undo (created on first access, reused afterwards).
    const texts = new Map();
    const undos = new Map();
    const getText = (fileId) => {
      const key = fileId || 'main';
      let t = texts.get(key);
      if (!t) { t = ydoc.getText(textKeyFor(key)); texts.set(key, t); }
      return t;
    };
    const getUndo = (fileId) => {
      const key = fileId || 'main';
      let u = undos.get(key);
      if (!u) { u = new Y.UndoManager(getText(key)); undos.set(key, u); }
      return u;
    };

    // Every room has at least a default file. Setting the same key twice is idempotent,
    // so two clients racing to seed cannot create duplicates.
    if (!filesMap.has('main')) filesMap.set('main', { name: defaultName(handlers.current.defaultLanguage), language: handlers.current.defaultLanguage || 'javascript', order: 0 });

    const readFiles = () => setFiles(
      [...filesMap.entries()].map(([id, f]) => ({ id, ...f })).sort((a, b) => (a.order || 0) - (b.order || 0) || a.id.localeCompare(b.id)),
    );
    readFiles();
    filesMap.observe(readFiles);

    // `order` lets a batch import keep the picked order instead of collapsing to Date.now().
    const addFile = (name, language, order) => {
      const id = newId();
      filesMap.set(id, { name: name || `untitled.${EXT[language] || 'txt'}`, language, order: order ?? Date.now() });
      return id;
    };
    const renameFile = (id, name) => { const f = filesMap.get(id); if (f && name) filesMap.set(id, { ...f, name }); };
    const deleteFile = (id) => { if (id !== 'main') filesMap.delete(id); };

    const { color, colorLight } = colorFor(user.id);
    provider.awareness.setLocalStateField('user', { name: user.name, color, colorLight });

    const onStatus = ({ status: s }) => setStatus(s); // connecting | connected | disconnected
    const onAwareness = () => {
      const list = [];
      // `call` is set (via useCall) while a peer is in the voice/video call: { mic, cam, screen }.
      provider.awareness.getStates().forEach((s, clientId) => s.user && list.push({ clientId, ...s.user, file: s.file, call: s.call }));
      setPeers(list);
    };
    provider.on('status', onStatus);
    // The server closes our socket with an app-specific code when the owner changes/removes our role.
    const onClose = (event) => {
      if (event?.code === CLOSE_ROLE_CHANGED) handlers.current.onRoleChanged?.(); // provider reconnects by itself
      if (event?.code === CLOSE_REMOVED) { provider.disconnect(); handlers.current.onRemoved?.(); }
      if (event?.code === CLOSE_ROOM_DELETED) { provider.disconnect(); handlers.current.onDeleted?.(); }
    };
    provider.on('connection-close', onClose);
    provider.awareness.on('change', onAwareness);

    setSession({ ydoc, awareness: provider.awareness, getText, getUndo, addFile, renameFile, deleteFile });
    return () => {
      provider.off('connection-close', onClose);
      provider.awareness.off('change', onAwareness);
      filesMap.unobserve(readFiles);
      provider.destroy();
      persistence.destroy(); // closes the IndexedDB handle but keeps the stored data for next time
      ydoc.destroy();
      setSession(null);
      setFiles([]);
    };
  }, [roomId, user?.id, user?.name]);

  return { ...(session || {}), files, status, peers, ready: !!session };
}
