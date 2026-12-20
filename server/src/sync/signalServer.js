// Minimal WebRTC signaling relay. Peers in the same room exchange SDP offers/answers and
// ICE candidates through here; the media itself flows peer-to-peer (full mesh) and never
// touches the server. Every socket is authorized exactly like the sync socket.
//
// wire format (JSON text frames)
//   client → server  { t:'hello', pid }             register this peer's id (its Yjs awareness clientID)
//                    { t:'sig', to, payload }       relay a signaling payload to one peer
//   server → client  { t:'welcome', self, peers }   your id + ids already in the call
//                    { t:'joined', pid }            a peer joined
//                    { t:'left', pid }              a peer left
//                    { t:'sig', from, payload }     a signaling payload addressed to you
import { WebSocketServer } from 'ws';
import { reject, roomIdFromPath, authenticateUpgrade, authorizeRoom } from './upgradeAuth.js';

const MAX_MESSAGE_BYTES = 64 * 1024; // SDP blobs are a few KB; anything larger is refused
const HEARTBEAT_MS = 30000;

const wss = new WebSocketServer({ noServer: true, handleProtocols: (protocols) => (protocols.has('bearer') ? 'bearer' : false) });
const rooms = new Map();  // roomId -> Set<ws>  (who is currently in the call)
const byPeer = new Map(); // pid -> ws

const send = (ws, msg) => {
  if (ws.readyState === 1) ws.send(JSON.stringify(msg), (err) => err && ws.close());
};

function leave(ws) {
  const set = rooms.get(ws.roomId);
  if (set) {
    set.delete(ws);
    if (!set.size) rooms.delete(ws.roomId);
  }
  // Only the socket that still owns the id announces the departure (a reconnect may have taken it over).
  if (ws.peerId && byPeer.get(ws.peerId) === ws) {
    byPeer.delete(ws.peerId);
    for (const p of rooms.get(ws.roomId) || []) send(p, { t: 'left', pid: ws.peerId });
  }
}

wss.on('connection', (ws) => {
  ws.on('message', (data) => {
    if (data.length > MAX_MESSAGE_BYTES) return ws.close(1009, 'Message too large');
    let msg;
    try { msg = JSON.parse(data.toString()); } catch { return; }

    if (msg.t === 'hello') {
      const pid = String(msg.pid || '').slice(0, 64);
      if (!pid) return ws.close(1008, 'Missing peer id');
      ws.peerId = pid;
      byPeer.set(pid, ws);

      const set = rooms.get(ws.roomId) || new Set();
      rooms.set(ws.roomId, set);
      const peers = [...set].map((p) => p.peerId).filter(Boolean);
      set.add(ws);

      send(ws, { t: 'welcome', self: pid, peers });
      for (const p of set) if (p !== ws) send(p, { t: 'joined', pid });
      return;
    }

    if (msg.t === 'sig') {
      const target = byPeer.get(String(msg.to || ''));
      if (target && target.roomId === ws.roomId) send(target, { t: 'sig', from: ws.peerId, payload: msg.payload });
    }
  });

  ws.on('close', () => leave(ws));

  // Heartbeat: drop dead sockets so ghost participants disappear.
  ws.isAlive = true;
  ws.on('pong', () => (ws.isAlive = true));
});

const interval = setInterval(() => {
  wss.clients.forEach((ws) => {
    if (!ws.isAlive) return ws.terminate();
    ws.isAlive = false;
    ws.ping();
  });
}, HEARTBEAT_MS);
wss.on('close', () => clearInterval(interval));

/** Hand a raw `/signal/<roomId>` upgrade to the relay after the shared auth checks. */
export async function handleSignalUpgrade(req, socket, head) {
  try {
    const url = new URL(req.url, 'http://localhost');
    const roomId = roomIdFromPath(url, 'signal');
    if (!roomId) return reject(socket, 404, 'Not Found');

    const auth = await authenticateUpgrade(req);
    if (auth.reject) return reject(socket, auth.reject.code, auth.reject.text);

    const access = await authorizeRoom(roomId, auth.userId);
    if (access.reject) return reject(socket, access.reject.code, access.reject.text);

    wss.handleUpgrade(req, socket, head, (ws) => {
      ws.roomId = String(access.room._id);
      ws.userId = auth.userId;
      wss.emit('connection', ws);
    });
  } catch (err) {
    console.error('[signal] upgrade error', err);
    reject(socket, 500, 'Server Error');
  }
}
