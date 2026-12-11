import mongoose from 'mongoose';
import { ROLES } from '../config/constants.js';

const roomSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true },
    language: { type: String, enum: ['javascript', 'python'], default: 'javascript' },
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    members: [
      {
        _id: false,
        user: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
        role: { type: String, enum: [ROLES.EDITOR, ROLES.VIEWER], default: ROLES.EDITOR },
      },
    ],
    // Anyone with this token can join via POST /api/rooms/join with `shareRole`.
    shareToken: { type: String, index: true },
    shareRole: { type: String, enum: [ROLES.EDITOR, ROLES.VIEWER], default: ROLES.VIEWER },
  },
  { timestamps: true }
);

// Returns 'owner' | 'editor' | 'viewer' | null
roomSchema.methods.getRole = function (userId) {
  const id = String(userId);
  if (String(this.owner) === id) return ROLES.OWNER;
  const m = this.members.find((x) => String(x.user) === id);
  return m ? m.role : null;
};

export const Room = mongoose.model('Room', roomSchema);
