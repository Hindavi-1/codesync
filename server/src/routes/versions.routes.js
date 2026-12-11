import { Router } from 'express';
import { asyncHandler as h } from '../utils/asyncHandler.js';
import { requireRoomRole } from '../middleware/roomAccess.js';
import * as c from '../controllers/versions.controller.js';

// mounted at /api/rooms/:roomId/versions  (auth is applied by the parent router)
const router = Router({ mergeParams: true });
router.get('/', requireRoomRole('viewer'), h(c.list));
router.get('/:versionId', requireRoomRole('viewer'), h(c.get));
router.post('/', requireRoomRole('editor'), h(c.create));
router.post('/:versionId/restore', requireRoomRole('editor'), h(c.restore));
export default router;
