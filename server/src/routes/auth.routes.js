import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { asyncHandler } from '../middleware/errorHandler.js';
import { requireAuth } from '../middleware/auth.js';
import * as c from '../controllers/auth.controller.js';
import { validate } from '../middleware/validate.js';
import { registerBody, loginBody } from '../validation/schemas.js';

const r = Router();
const limiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 50 }); // brute-force protection

r.post('/register', limiter, validate(registerBody), asyncHandler(c.register));
r.post('/login', limiter, validate(loginBody), asyncHandler(c.login));
r.get('/me', requireAuth, asyncHandler(c.me));
r.post('/logout', requireAuth, asyncHandler(c.logout));

export default r;
