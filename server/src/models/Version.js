import mongoose from 'mongoose';

// A full Yjs state snapshot (Y.encodeStateAsUpdate) at a point in time.
const schema = new mongoose.Schema(
  {
    roomId: { type: mongoose.Schema.Types.ObjectId, ref: 'Room', required: true, index: true },
    snapshot: { type: Buffer, required: true },
    label: { type: String, default: '' },
    kind: { type: String, enum: ['manual', 'auto'], default: 'manual' }, // 'auto' = created by services/snapshot.service.js
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

export const Version = mongoose.model('Version', schema);
