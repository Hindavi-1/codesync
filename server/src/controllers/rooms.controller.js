import crypto from 'crypto';
import { Room } from '../models/Room.js';
import { DocUpdate } from '../models/DocUpdate.js';
import { Version } from '../models/Version.js';
import { User } from '../models/User.js';
import { applyRoleChange, closeRoom } from '../sync/docManager.js';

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
  // Disconnect live clients + drop the in-memory doc first, so nothing flushes the doc back
  // (which would recreate orphan DocUpdate rows) after we delete the persisted records.
  await closeRoom(req.room._id);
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

// GET /api/rooms/:roomId/members  (owner only) – members with names for the share modal
export async function listMembers(req, res) {
  const users = await User.find({ _id: { $in: req.room.members.map((m) => m.user) } }).select('name email');
  const byId = new Map(users.map((u) => [String(u._id), u]));
  res.json({
    members: req.room.members.map((m) => ({
      userId: String(m.user),
      role: m.role,
      name: byId.get(String(m.user))?.name,
      email: byId.get(String(m.user))?.email,
    })),
  });
}

// PATCH /api/rooms/:roomId/members/:userId { role }  (owner only)
// The user's live sockets are updated/closed right away (see sync/docManager.js applyRoleChange).
export async function updateMember(req, res) {
  const { role } = req.body || {};
  if (!['editor', 'viewer'].includes(role)) return res.status(400).json({ error: 'role must be editor or viewer' });
  const member = req.room.members.find((m) => String(m.user) === req.params.userId);
  if (!member) return res.status(404).json({ error: 'Member not found' });
  member.role = role;
  await req.room.save();
  applyRoleChange(req.room._id, req.params.userId, role);
  res.json({ member: { userId: req.params.userId, role } });
}

// DELETE /api/rooms/:roomId/members/:userId  (owner only) – remove a member and kick their sockets
export async function removeMember(req, res) {
  const before = req.room.members.length;
  req.room.members = req.room.members.filter((m) => String(m.user) !== req.params.userId);
  if (req.room.members.length === before) return res.status(404).json({ error: 'Member not found' });
  await req.room.save();
  applyRoleChange(req.room._id, req.params.userId, null);
  res.status(204).end();
}

