import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';

export const signToken = (userId) =>
  jwt.sign({ sub: String(userId) }, env.jwtSecret, { expiresIn: '7d' });

// Throws if invalid/expired. Returns the payload ({ sub, iat, exp }).
export const verifyToken = (token) => jwt.verify(token, env.jwtSecret);
