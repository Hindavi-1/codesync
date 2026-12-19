import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';

// `tv` (token version) lets a user's tokens be revoked: bump User.tokenVersion and old tokens stop verifying.
export const signToken = (userId, tokenVersion = 0) =>
  jwt.sign({ sub: String(userId), tv: tokenVersion }, env.jwtSecret, { expiresIn: '7d' });

// Throws if invalid/expired. Returns the payload ({ sub, tv, iat, exp }).
export const verifyToken = (token) => jwt.verify(token, env.jwtSecret);
