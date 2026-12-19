import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { asyncHandler as h } from '../middleware/errorHandler.js';
import { requireAuth } from '../middleware/auth.js';
import { requireRoomRole } from '../middleware/roomAccess.js';
import * as rooms from '../controllers/rooms.controller.js';
import * as versions from '../controllers/versions.controller.js';
import { explainCode } from '../controllers/ai.controller.js';
import { validate } from '../middleware/validate.js';
import {
  createRoomBody, joinRoomBody, updateShareBody, memberRoleBody, memberParams, createVersionBody, explainBody,
} from '../validation/schemas.js';

const r = Router();
r.use(requireAuth);

r.get('/', h(rooms.listRooms));
r.post('/', validate(createRoomBody), h(rooms.createRoom));
r.post('/join', validate(joinRoomBody), h(rooms.joinRoom));

r.get('/:roomId', requireRoomRole('viewer'), h(rooms.getRoom));
r.delete('/:roomId', requireRoomRole('owner'), h(rooms.deleteRoom));
r.patch('/:roomId/share', requireRoomRole('owner'), validate(updateShareBody), h(rooms.updateShare));

// Member management (owner only). Role changes also kick/downgrade the user's live sockets.
r.get('/:roomId/members', requireRoomRole('owner'), h(rooms.listMembers));
r.patch('/:roomId/members/:userId', requireRoomRole('owner'), validate(memberParams, 'params'), validate(memberRoleBody), h(rooms.updateMember));
r.delete('/:roomId/members/:userId', requireRoomRole('owner'), validate(memberParams, 'params'), h(rooms.removeMember));

// Version history
r.get('/:roomId/versions', requireRoomRole('viewer'), h(versions.listVersions));
r.post('/:roomId/versions', requireRoomRole('editor'), validate(createVersionBody), h(versions.createVersion));
r.get('/:roomId/versions/:versionId', requireRoomRole('viewer'), h(versions.previewVersion));
r.post('/:roomId/versions/:versionId/restore', requireRoomRole('editor'), h(versions.restoreVersion));

// AI explain (rate limited: LLM calls cost money).
// Key by user, not IP: behind a proxy/NAT (e.g. Render) many users share one IP, which would
// otherwise collapse everyone into a single bucket.
const aiLimiter = rateLimit({ windowMs: 60 * 1000, limit: 10, keyGenerator: (req) => String(req.userId) });
r.post('/:roomId/explain', aiLimiter, requireRoomRole('viewer'), validate(explainBody), h(explainCode));

export default r;
