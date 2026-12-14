/**
 * Unit tests for Zod schemas (`validation/schemas.js`), `validate()` middleware,
 * and `snapshotIfChanged()` idle-room skipping (no database required).
 */
import { describe, it, expect, vi } from 'vitest';
import * as Y from 'yjs';
import { validate } from '../src/middleware/validate.js';
import {
  registerBody, createRoomBody, memberRoleBody, memberParams, explainBody,
} from '../src/validation/schemas.js';

vi.mock('../src/models/Version.js', () => ({
  Version: {
    create: vi.fn(async (doc) => ({ _id: 'v1', ...doc })),
    find: vi.fn(() => ({ sort: () => ({ skip: () => ({ select: () => ({ lean: async () => [] }) }) }) })),
    deleteMany: vi.fn(),
  },
}));

const { snapshotIfChanged } = await import('../src/services/snapshot.service.js');
const { Version } = await import('../src/models/Version.js');

function runMiddleware(mw, req) {
  let statusCode = 200;
  let body = null;
  let nextCalled = false;
  const res = {
    status(c) { statusCode = c; return this; },
    json(b) { body = b; return this; },
  };
  mw(req, res, () => { nextCalled = true; });
  return { statusCode, body, nextCalled };
}

describe('validation middleware & schemas', () => {
  it('trims/lowercases valid input and strips unknown fields', () => {
    const req = { body: { email: '  Alice@Example.COM ', name: ' Alice ', password: 'secret123', admin: true } };
    const r = runMiddleware(validate(registerBody), req);
    expect(r.nextCalled).toBe(true);
    expect(req.body).toEqual({ email: 'alice@example.com', name: 'Alice', password: 'secret123' });
  });

  it('rejects invalid input with 400 and readable field message', () => {
    const req = { body: { title: '   ' } };
    const r = runMiddleware(validate(createRoomBody), req);
    expect(r.nextCalled).toBe(false);
    expect(r.statusCode).toBe(400);
    expect(r.body.error).toMatch(/^title:/);
    expect(Array.isArray(r.body.details)).toBe(true);
  });

  it('validates member roles, 24-char ids, and explain payload limits', () => {
    expect(runMiddleware(validate(memberRoleBody), { body: { role: 'owner' } }).statusCode).toBe(400);
    expect(runMiddleware(validate(memberRoleBody), { body: { role: 'editor' } }).nextCalled).toBe(true);
    expect(runMiddleware(validate(memberParams, 'params'), { params: { roomId: 'bad', userId: 'a'.repeat(24) } }).statusCode).toBe(400);
    expect(runMiddleware(validate(explainBody), { body: { code: 'x'.repeat(8001) } }).statusCode).toBe(400);
  });
});

describe('snapshotIfChanged', () => {
  it('skips idle docs and creates a snapshot only after rev advances', async () => {
    Version.create.mockClear();
    const doc = new Y.Doc();
    doc.roomId = 'r1';
    doc.rev = 0;

    expect(await snapshotIfChanged(doc)).toBeNull();
    expect(Version.create).not.toHaveBeenCalled();

    doc.getText('content').insert(0, 'hi');
    doc.rev = 1;
    const snap = await snapshotIfChanged(doc);
    expect(snap).not.toBeNull();
    expect(snap.kind).toBe('auto');
    expect(Version.create).toHaveBeenCalledTimes(1);

    // No further edits -> skipped again
    expect(await snapshotIfChanged(doc)).toBeNull();
    expect(Version.create).toHaveBeenCalledTimes(1);
  });
});
