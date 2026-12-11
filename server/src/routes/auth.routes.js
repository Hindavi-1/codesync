import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { asyncHandler } from '../middleware/errorHandler.js';
import { requireAuth } from '../middleware/auth.js';
import * as c from '../controllers/auth.controller.js';

const r = Router();
const limiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 50 }); // brute-force protection

r.post('/register', limiter, asyncHandler(c.register));
r.post('/login', limiter, asyncHandler(c.login));
r.get('/me', requireAuth, asyncHandler(c.me));

export default r;
