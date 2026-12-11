import { Room } from '../models/Room.js';
import { User } from '../models/User.js';
import { DocUpdate } from '../models/DocUpdate.js';
import { Version } from '../models/Version.js';
import { HttpError } from '../utils/httpError.js';
import * as docManager from '../sync/docManager.js';

/** Returns 'owner' | 'editor' | 'viewer' | null. Used by REST middleware AND the WS server. */
export async function getUserRole(roomId, userId) {
  if (!/^[a-f0-9]{24}$/i.test(roomId)) return null;
  const room = await Room.findOne({ _id: roomId, 'members.userId': userId }, { 'members.$': 1 }).lean();
  return room?.members?.[0]?.role ?? null;
}

export async function createRoom(userId, { title, language }) {
  if (!title?.trim()) throw new HttpError(400, 'title is required');
  const room = await Room.create({
    title,
    language,
    ownerId: userId,
    members: [{ userId, role: 'owner' }],
  });
  return toDto(room, 'owner');
}

export async function listRooms(userId) {
  const rooms = await Room.find({ 'members.userId': userId }).sort({ updatedAt: -1 }).lean();
  return rooms.map((r) => toDto(r, r.members.find((m) => String(m.userId) === userId).role));
}

/** Returns the room + members (with names). shareToken only visible to the owner. */
export async function getRoom(roomId, role) {
  const room = await Room.findById(roomId).lean();
  if (!room) throw new HttpError(404, 'Room not found');
  const users = await User.find({ _id: { $in: room.members.map((m) => m.userId) } }, 'name email').lean();
  const byId = new Map(users.map((u) => [String(u._id), u]));
  return {
    ...toDto(room, role),
    members: room.members.map((m) => ({
      userId: String(m.userId),
      role: m.role,
      name: byId.get(String(m.userId))?.name,
      email: byId.get(String(m.userId))?.email,
    })),
  };
}

export async function joinByToken(userId, shareToken) {
  const room = await Room.findOne({ shareToken });
  if (!room) throw new HttpError(404, 'Invalid or expired invite link');
  const existing = room.members.find((m) => String(m.userId) === userId);
  if (!existing) {
    room.members.push({ userId, role: room.inviteRole });
    await room.save();
  }
  return { roomId: String(room._id) };
}

export async function setMemberRole(roomId, targetUserId, role) {
  if (!['editor', 'viewer'].includes(role)) throw new HttpError(400, 'role must be editor or viewer');
  const room = await Room.findById(roomId);
  const member = room?.members.find((m) => String(m.userId) === targetUserId);
  if (!member) throw new HttpError(404, 'Member not found');
  if (member.role === 'owner') throw new HttpError(400, 'Cannot change the owner role');
  member.role = role;
  await room.save();
  docManager.refreshConnectionRole(roomId, targetUserId, role); // apply to live sockets immediately
}

export async function removeMember(roomId, targetUserId) {
  const room = await Room.findById(roomId);
  const member = room?.members.find((m) => String(m.userId) === targetUserId);
  if (!member) throw new HttpError(404, 'Member not found');
  if (member.role === 'owner') throw new HttpError(400, 'Cannot remove the owner');
  room.members = room.members.filter((m) => String(m.userId) !== targetUserId);
  await room.save();
  docManager.refreshConnectionRole(roomId, targetUserId, null); // null => disconnect
}

export async function deleteRoom(roomId) {
  await docManager.closeRoom(roomId); // disconnect clients, drop in-memory doc
  await Promise.all([
    DocUpdate.deleteMany({ roomId }),
    Version.deleteMany({ roomId }),
    Room.deleteOne({ _id: roomId }),
  ]);
}

function toDto(room, role) {
  return {
    id: String(room._id),
    title: room.title,
    language: room.language,
    ownerId: String(room.ownerId),
    role,
    inviteRole: room.inviteRole,
    shareToken: role === 'owner' ? room.shareToken : undefined,
    updatedAt: room.updatedAt,
  };
}
