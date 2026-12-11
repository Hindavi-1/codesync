import crypto from 'crypto';
import { Room } from '../models/Room.js';
import { DocUpdate } from '../models/DocUpdate.js';
import { Version } from '../models/Version.js';

const roomDto = (room, role) => ({
  id: room._id,
  title: room.title,
  language: room.language,
  owner: room.owner,
  role,
  // Only the owner may see the invite token.
  shareToken: role === 'owner' ? room.shareToken : undefined,
  shareRole: room.shareRole,
  updatedAt: room.updatedAt,
});

export async function listRooms(req, res) {
  const rooms = await Room.find({ $or: [{ owner: req.userId }, { 'members.user': req.userId }] }).sort({ updatedAt: -1 });
  res.json({ rooms: rooms.map((r) => roomDto(r, r.getRole(req.userId))) });
}

export async function createRoom(req, res) {
  const { title, language } = req.body || {};
  if (!title) return res.status(400).json({ error: 'title required' });
  const room = await Room.create({
    title,
    language: language === 'python' ? 'python' : 'javascript',
    owner: req.userId,
    shareToken: crypto.randomBytes(12).toString('hex'),
  });
  res.status(201).json({ room: roomDto(room, 'owner') });
}

// req.room / req.role are set by requireRoomRole middleware
export async function getRoom(req, res) {
  res.json({ room: roomDto(req.room, req.role) });
}

export async function deleteRoom(req, res) {
  await Promise.all([
    Room.deleteOne({ _id: req.room._id }),
    DocUpdate.deleteMany({ roomId: req.room._id }),
    Version.deleteMany({ roomId: req.room._id }),
  ]);
  res.status(204).end();
}

// POST /api/rooms/join { shareToken }
export async function joinRoom(req, res) {
  const room = await Room.findOne({ shareToken: req.body?.shareToken });
  if (!room) return res.status(404).json({ error: 'Invalid invite link' });
  if (!room.getRole(req.userId)) {
    room.members.push({ user: req.userId, role: room.shareRole });
    await room.save();
  }
  res.json({ room: roomDto(room, room.getRole(req.userId)) });
}

// PATCH /api/rooms/:roomId/share { shareRole }  (owner only) – what role invite links grant
export async function updateShare(req, res) {
  const { shareRole, regenerate } = req.body || {};
  if (['editor', 'viewer'].includes(shareRole)) req.room.shareRole = shareRole;
  if (regenerate) req.room.shareToken = crypto.randomBytes(12).toString('hex');
  await req.room.save();
  res.json({ room: roomDto(req.room, req.role) });
}

// TODO(TRAE): PATCH /api/rooms/:roomId/members/:userId { role } and DELETE (owner only).
// After changing a role, kick that user's live sockets (see sync/README.md TODO #1).
