// Shared authorization for WebSocket upgrades: the Yjs sync socket (/ws) and the WebRTC
// signaling socket (/signal) must enforce identical rules, so the JWT + tokenVersion +
// room-role checks live here in one place.
import mongoose from 'mongoose';
import { verifyToken } from '../utils/jwt.js';
import { Room } from '../models/Room.js';
import { User } from '../models/User.js';

/** Reject a raw (pre-upgrade) socket with a minimal HTTP response. */
export function reject(socket, code, text) {
  socket.write(`HTTP/1.1 ${code} ${text}\r\nConnection: close\r\n\r\n`);
  socket.destroy();
}

/** Pull the 24-hex room id out of `/<prefix>/<roomId>`, or null when the path doesn't match. */
export function roomIdFromPath(url, prefix) {
  const m = url.pathname.match(new RegExp(`^/${prefix}/([a-fA-F0-9]{24})$`));
  return m && mongoose.isValidObjectId(m[1]) ? m[1] : null;
}

/** Verify the `bearer, <JWT>` subprotocol and the tokenVersion revocation counter. */
export async function authenticateUpgrade(req) {
  const protocols = String(req.headers['sec-websocket-protocol'] || '')
    .split(',').map((s) => s.trim()).filter(Boolean);
  const token = protocols.find((p) => p !== 'bearer') || '';

  let payload;
  try {
    payload = verifyToken(token);
  } catch {
    return { reject: { code: 401, text: 'Unauthorized' } };
  }

  // Same revocation check as the REST middleware: a logout bumps tokenVersion and kills sockets too.
  const user = await User.findById(payload.sub).select('tokenVersion').lean();
  if (!user || (user.tokenVersion || 0) !== (payload.tv || 0)) return { reject: { code: 401, text: 'Unauthorized' } };
  return { userId: payload.sub };
}

/** Look up the room and the caller's role in it. */
export async function authorizeRoom(roomId, userId) {
  const room = await Room.findById(roomId);
  const role = room?.getRole(userId);
  if (!role) return { reject: { code: 403, text: 'Forbidden' } };
  return { room, role };
}
