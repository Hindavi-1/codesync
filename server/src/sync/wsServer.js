// Attaches the Yjs sync WebSocket to the HTTP server.
// URL: ws://host/ws/<roomId>?token=<JWT>
import { WebSocketServer } from 'ws';
import mongoose from 'mongoose';
import { verifyToken } from '../utils/jwt.js';
import { Room } from '../models/Room.js';
import { getOrLoadDoc, removeConn } from './docManager.js';
import { handleMessage, sendSyncStep1, sendAwareness } from './protocol.js';

function reject(socket, code, text) {
  socket.write(`HTTP/1.1 ${code} ${text}\r\nConnection: close\r\n\r\n`);
  socket.destroy();
}

export function attachWebSocketServer(httpServer) {
  const wss = new WebSocketServer({ noServer: true });

  httpServer.on('upgrade', async (req, socket, head) => {
    try {
      const url = new URL(req.url, 'http://localhost');
      const m = url.pathname.match(/^\/ws\/([a-fA-F0-9]{24})$/);
      if (!m || !mongoose.isValidObjectId(m[1])) return reject(socket, 404, 'Not Found');

      let userId;
      try {
        userId = verifyToken(url.searchParams.get('token') || '').sub;
      } catch {
        return reject(socket, 401, 'Unauthorized');
      }

      const room = await Room.findById(m[1]);
      const role = room?.getRole(userId);
      if (!role) return reject(socket, 403, 'Forbidden');

      // Load the doc BEFORE upgrading so no client message is lost while loading.
      const doc = await getOrLoadDoc(room._id);
      wss.handleUpgrade(req, socket, head, (ws) => {
        ws.role = role;
        ws.userId = userId;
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
