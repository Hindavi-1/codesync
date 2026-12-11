import mongoose from 'mongoose';

// Append-only log of Yjs binary updates. Replaying all rows into a Y.Doc
// reconstructs the document. See services/persistence.service.js.
const schema = new mongoose.Schema({
  roomId: { type: mongoose.Schema.Types.ObjectId, ref: 'Room', required: true, index: true },
  update: { type: Buffer, required: true },
  createdAt: { type: Date, default: Date.now },
});

export const DocUpdate = mongoose.model('DocUpdate', schema);
