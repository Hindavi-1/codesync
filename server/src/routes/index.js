import { Router } from 'express';
import authRoutes from './auth.routes.js';
import roomRoutes from './rooms.routes.js';

const r = Router();
r.get('/health', (_req, res) => res.json({ ok: true }));
r.use('/auth', authRoutes);
r.use('/rooms', roomRoutes);
export default r;
