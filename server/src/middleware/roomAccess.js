import mongoose from 'mongoose';
import { Room } from '../models/Room.js';
import { hasRole } from '../config/constants.js';

// Usage: router.get('/:roomId', requireAuth, requireRoomRole('viewer'), handler)
export const requireRoomRole = (minRole) => async (req, res, next) => {
  try {
    const { roomId } = req.params;
    if (!mongoose.isValidObjectId(roomId)) return res.status(400).json({ error: 'Bad room id' });
    const room = await Room.findById(roomId);
    if (!room) return res.status(404).json({ error: 'Room not found' });
    const role = room.getRole(req.userId);
    if (!hasRole(role, minRole)) return res.status(403).json({ error: 'Forbidden' });
    req.room = room;
    req.role = role;
    next();
  } catch (e) {
    next(e);
  }
};
