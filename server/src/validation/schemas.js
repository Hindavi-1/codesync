// Request-body / params schemas (zod). Applied in routes via middleware/validate.js.
// The controllers keep their own checks as a second line of defence.
import { z } from 'zod';

const roleForMembers = z.enum(['editor', 'viewer']);
const objectId = z.string().regex(/^[a-fA-F0-9]{24}$/, 'must be a 24-character id');

export const registerBody = z.object({
  email: z.string().trim().toLowerCase().email().max(200),
  name: z.string().trim().min(1).max(80),
  password: z.string().min(6, 'must be at least 6 characters').max(200),
});

export const loginBody = z.object({
  email: z.string().trim().min(1).max(200),
  password: z.string().min(1).max(200),
});

export const createRoomBody = z.object({
  title: z.string().trim().min(1, 'is required').max(120),
  language: z.enum(['javascript', 'python']).optional(),
});

export const joinRoomBody = z.object({ shareToken: z.string().trim().min(1).max(100) });

export const updateShareBody = z.object({
  shareRole: roleForMembers.optional(),
  regenerate: z.boolean().optional(),
});

export const memberRoleBody = z.object({ role: roleForMembers });
export const memberParams = z.object({ roomId: objectId, userId: objectId });

export const createVersionBody = z.object({ label: z.string().trim().max(120).optional() });

export const explainBody = z.object({
  code: z.string().min(1, 'is required').max(8000, 'is too long (max 8000 chars)'),
  language: z.string().max(30).optional(),
  task: z.enum(['explain', 'refactor', 'comment', 'complete']).optional(),
});
