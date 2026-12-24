import test from 'node:test';
import assert from 'node:assert/strict';
import app from '../app.js';

async function withServer(run) {
  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  try {
    await run(baseUrl);
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
}

test('health endpoint is available and sends security headers', async () => {
  await withServer(async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/health`);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
    assert.deepEqual(await response.json(), { success: true, data: { status: 'ok' } });
  });
});

test('protected management endpoints reject unauthenticated requests', async () => {
  await withServer(async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/courses`);
    assert.equal(response.status, 401);
    assert.equal((await response.json()).error, 'Authentication required');
  });
});

test('Phase 2 modules reject unauthenticated requests', async () => {
  await withServer(async (baseUrl) => {
    for (const path of [
      '/api/phase2/attendance',
      '/api/phase2/fee-structures',
      '/api/phase2/materials',
      '/api/phase2/assignments',
      '/api/phase2/tests',
    ]) {
      const response = await fetch(`${baseUrl}${path}`);
      assert.equal(response.status, 401, `${path} must require an authenticated session`);
      assert.equal((await response.json()).error, 'Authentication required');
    }
  });
});

test('invalid authentication input returns a client validation error', async () => {
  await withServer(async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(response.status, 400);
    assert.equal((await response.json()).error, 'Invalid request data');
  });
});
