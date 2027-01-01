// This opt-in integration check creates a fictional account and project.
// Run ONLY against a Branchlight instance backed by a disposable database.
// BRANCHLIGHT_DISPOSABLE=1 BASE_URL=http://127.0.0.1:3000 node tests/raw-step-http.mjs
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

const base = new URL(process.env.BASE_URL ?? 'http://127.0.0.1:3000');
if (process.env.BRANCHLIGHT_DISPOSABLE !== '1' || base.protocol !== 'http:' ||
    !['127.0.0.1', '[::1]'].includes(base.hostname) || base.username || base.password) {
  throw new Error('Use BRANCHLIGHT_DISPOSABLE=1 and an HTTP loopback IP for a disposable local test instance.');
}

let cookie;
async function request(path, method = 'GET', data) {
  const headers = { origin: base.origin };
  if (cookie) headers.cookie = cookie;
  if (data !== undefined) headers['content-type'] = 'application/json';
  const res = await fetch(new URL(path, base.origin), {
    method, headers, body: data === undefined ? undefined : JSON.stringify(data),
    redirect: 'error', signal: AbortSignal.timeout(15000),
  });
  return { res, body: await res.json() };
}

const signup = await request('/api/auth', 'POST', {
  action: 'signup', email: `raw-step-${randomUUID()}@example.test`, password: randomUUID(),
});
assert.equal(signup.res.status, 200, 'sign up fictional owner');
cookie = signup.res.headers.get('set-cookie')?.split(';', 1)[0];
assert.ok(cookie, 'session cookie issued');
const created = await request('/api/workspace', 'POST', { action: 'create', name: 'Raw step validation rehearsal' });
assert.equal(created.res.status, 200, 'create disposable project');
const projectId = created.body.id;
assert.equal(typeof projectId, 'string');
const id = encodeURIComponent(projectId);
const traceId = randomUUID();
const ingest = steps => request('/api/ingest/raw?projectId=' + id, 'POST', { traceId, steps });
async function list() {
  const result = await request('/api/workspace?action=runs&projectId=' + id);
  assert.equal(result.res.status, 200, 'list runs');
  return result.body.runs;
}

try {
  assert.equal((await list()).length, 0);
  for (const steps of [[{ id: 'step-2' }, {}], [{ name: 'first' }, null]]) {
    const response = await ingest(steps);
    assert.equal(response.res.status, 400, 'invalid raw file rejected');
    assert.equal(response.body.error?.code, 'invalid_payload');
    assert.equal((await list()).length, 0, 'no run persisted after failure');
  }
  const valid = [{ name: 'start' }, { spanId: 'child', parentId: 'step-1', name: 'finish' }];
  const accepted = await ingest(valid);
  assert.equal(accepted.res.status, 201);
  assert.equal(accepted.body.created, 1);
  const replay = await ingest(valid);
  assert.equal(replay.res.status, 200);
  assert.equal(replay.body.duplicates, 1);
  const runs = await list();
  assert.equal(runs.length, 1);
  assert.equal(runs[0].status, 'finalized');
  assert.equal(runs[0].nodeCount, 2, 'both valid steps persisted');
  console.log('PASS: invalid raw steps rejected without a partial run; a corrected file and its replay retain exactly two spans.');
} finally {
  const cleanup = await request('/api/workspace', 'POST', { action: 'deleteProject', projectId });
  assert.equal(cleanup.res.status, 200, 'remove only this synthetic project');
  // The synthetic account disappears when the disposable test database is discarded.
}
