import test from 'node:test';
import assert from 'node:assert/strict';
import { hashToken } from '../utils/tokens.js';
import { getPagination } from '../utils/responses.js';
import { allowRoles, requirePasswordChanged } from '../middleware/requireAuth.js';

test('refresh-token hashes are deterministic and not plaintext', () => {
  const first = hashToken('example-refresh-secret');
  assert.equal(first, hashToken('example-refresh-secret'));
  assert.notEqual(first, 'example-refresh-secret');
  assert.equal(first.length, 64);
});

test('pagination bounds page size and normalizes invalid input', () => {
  assert.deepEqual(getPagination({ page: '-2', limit: '500' }), { page: 1, limit: 100, skip: 0 });
  assert.deepEqual(getPagination({ page: '3', limit: '10' }), { page: 3, limit: 10, skip: 20 });
});

test('role authorization denies unlisted roles and allows explicit roles', async () => {
  let denied;
  allowRoles('owner')({ user: { role: 'admin' } }, {}, (error) => { denied = error; });
  assert.equal(denied.status, 403);
  let allowed = false;
  allowRoles('owner')({ user: { role: 'owner' } }, {}, (error) => { allowed = error === undefined; });
  assert.equal(allowed, true);
});

test('must-change-password gate denies management access until password update', () => {
  let denied;
  requirePasswordChanged({ user: { mustChangePassword: true } }, {}, (error) => { denied = error; });
  assert.equal(denied.status, 403);
  let allowed = false;
  requirePasswordChanged({ user: { mustChangePassword: false } }, {}, (error) => { allowed = error === undefined; });
  assert.equal(allowed, true);
});
