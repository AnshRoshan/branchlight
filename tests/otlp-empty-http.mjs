// Synthetic, opt-in end-to-end regression. Only use a disposable loopback database/instance.
// BRANCHLIGHT_DISPOSABLE=1 BASE_URL=http://127.0.0.1:3000 node tests/otlp-empty-http.mjs
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

const base = new URL(process.env.BASE_URL ?? 'http://127.0.0.1:3000');
if (process.env.BRANCHLIGHT_DISPOSABLE !== '1' || base.protocol !== 'http:' ||
    !['127.0.0.1', '[::1]'].includes(base.hostname) || base.username || base.password) {
  throw new Error('Use a disposable Branchlight instance on a loopback IP and set BRANCHLIGHT_DISPOSABLE=1.');
}
async function request(path, { body, cookie, key } = {}) {
  const headers = { origin: base.origin };
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (cookie) headers.cookie = cookie;
  if (key) headers.authorization = 'Bearer ' + key;
  const response = await fetch(new URL(path, base.origin), {
    method: body === undefined ? 'GET' : 'POST', headers, body: JSON.stringify(body),
    redirect: 'error', signal: AbortSignal.timeout(15000),
  });
  return { response, data: await response.json() };
}

const signup = await request('/api/auth', {
  body: { action: 'signup', email: 'otlp-empty-' + randomUUID() + '@example.test', password: randomUUID() },
});
assert.equal(signup.response.status, 200);
const cookie = signup.response.headers.get('set-cookie')?.split(';', 1)[0];
assert.ok(cookie);
const created = await request('/api/workspace', { cookie, body: { action: 'create', name: 'Empty OTLP rehearsal' } });
assert.equal(created.response.status, 200);
const { id: projectId, key } = created.data;
assert.ok(projectId && key);
const submit = body => request('/api/ingest/otlp', { key, body });
async function list() {
  const result = await request('/api/workspace?action=runs&projectId=' + encodeURIComponent(projectId), { cookie });
  assert.equal(result.response.status, 200);
  return result.data.runs;
}
async function success(body) {
  const { response, data } = await submit(body);
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type') ?? '', /^application\/json\b/);
  assert.deepEqual(data, {});
}
try {
  assert.equal((await request('/api/ingest/otlp', { body: {} })).response.status, 401);
  for (const batch of [{}, { resourceSpans: [] }, { resourceSpans: [{}, { scopeSpans: [{ spans: [] }] }] }]) {
    await success(batch);
  }
  assert.equal((await list()).length, 0, 'empty exports never create a run');
  assert.equal((await request('/api/ingest/raw', { key, body: { steps: [] } })).response.status, 400);

  const span = { traceId: '1'.repeat(32), spanId: '2'.repeat(16), name: 'synthetic example' };
  const invalid = await submit({ resourceSpans: [{ scopeSpans: [{ spans: [span] }, { spans: false }] }] });
  assert.equal(invalid.response.status, 400);
  assert.equal(invalid.data.error?.code, 'invalid_payload');
  assert.equal((await list()).length, 0, 'a malformed sibling must not produce a partial write');

  const mixed = { resourceSpans: [{}, { scopeSpans: [{}, { spans: [span] }] }] };
  await success(mixed);
  const before = await list();
  assert.equal(before.length, 1);
  assert.equal(before[0].nodeCount, 1);
  assert.equal(before[0].status, 'pending');
  await success({});
  await success(mixed);
  assert.deepEqual(await list(), before, 'empty exports and replays leave stored evidence unchanged');
  console.log('PASS: empty OTLP HTTP exports are authenticated, write-free successes; malformed batches are atomic and raw semantics are unchanged.');
} finally {
  const cleanup = await request('/api/workspace', { cookie, body: { action: 'deleteProject', projectId } });
  assert.equal(cleanup.response.status, 200);
}
