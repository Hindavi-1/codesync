// Attaches the Yjs sync WebSocket to the HTTP server and routes WebRTC signaling upgrades.
// URL: ws://host/ws/<roomId>      — y-websocket sync
//      ws://host/signal/<roomId>  — WebRTC signaling relay (see signalServer.js)
// The JWT is sent as the `bearer` WebSocket subprotocol
// (`Sec-WebSocket-Protocol: bearer, <JWT>`), never in the query string.
import { WebSocketServer } from 'ws';
import { getOrLoadDoc, removeConn } from './docManager.js';
import { handleMessage, sendSyncStep1, sendAwareness } from './protocol.js';
import { reject, roomIdFromPath, authenticateUpgrade, authorizeRoom } from './upgradeAuth.js';
import { handleSignalUpgrade } from './signalServer.js';

export function attachWebSocketServer(httpServer) {
  const wss = new WebSocketServer({ noServer: true, handleProtocols: (protocols) => (protocols.has('bearer') ? 'bearer' : false) });

  httpServer.on('upgrade', async (req, socket, head) => {
    try {
      const url = new URL(req.url, 'http://localhost');
      if (url.pathname.startsWith('/signal/')) return handleSignalUpgrade(req, socket, head);

      const roomId = roomIdFromPath(url, 'ws');
      if (!roomId) return reject(socket, 404, 'Not Found');

      const auth = await authenticateUpgrade(req);
      if (auth.reject) return reject(socket, auth.reject.code, auth.reject.text);

      const access = await authorizeRoom(roomId, auth.userId);
      if (access.reject) return reject(socket, access.reject.code, access.reject.text);

      // Load the doc BEFORE upgrading so no client message is lost while loading.
      const doc = await getOrLoadDoc(access.room._id);
      wss.handleUpgrade(req, socket, head, (ws) => {
        ws.role = access.role;
        ws.userId = auth.userId;
        wss.emit('connection', ws, doc);
      });
    } catch (err) {
      console.error('[ws] upgrade error', err);
      reject(socket, 500, 'Server Error');
    }
  });

  wss.on('connection', (ws, doc) => {
    ws.binaryType = 'arraybuffer';
    doc.conns.set(ws, new Set());

    ws.on('message', (data) => handleMessage(ws, doc, new Uint8Array(data)));
    ws.on('close', () => removeConn(doc, ws).catch(console.error));

    // Heartbeat: drop dead sockets so ghost cursors disappear.
    ws.isAlive = true;
    ws.on('pong', () => (ws.isAlive = true));

    sendSyncStep1(ws, doc);
    sendAwareness(ws, doc);
  });

  const interval = setInterval(() => {
    wss.clients.forEach((ws) => {
      if (!ws.isAlive) return ws.terminate();
      ws.isAlive = false;
      ws.ping();
    });
  }, 30000);
  wss.on('close', () => clearInterval(interval));

  return wss;
}
