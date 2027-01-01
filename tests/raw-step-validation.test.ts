import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeRawUpload } from '../src/lib/raw-step-validation.ts';

test('keeps valid raw steps, links and generated IDs in order', () => {
  const rows = normalizeRawUpload({ steps: [
    { name: 'start' }, { spanId: 'child', parentId: 'step-1', name: 'finish' },
  ] });
  assert.deepEqual(rows.map(s => [s.spanId, s.parentSpanId]), [
    ['step-1', null], ['child', 'step-1'],
  ]);
});

test('rejects duplicate effective IDs, including aliases, without echoing the ID', () => {
  assert.throws(
    () => normalizeRawUpload({ steps: [{ id: 'sample-id' }, { spanId: 'sample-id' }] }),
    { message: 'steps[1] and steps[0] resolve to the same span ID. Give each step a unique ID.' },
  );
});

test('detects a collision with a generated ID in either order', () => {
  for (const steps of [[{}, { id: 'step-1' }], [{ id: 'step-2' }, {}]]) {
    assert.throws(() => normalizeRawUpload({ steps }), /same span ID/);
  }
});

test('keeps span ID equality case-sensitive', () => {
  assert.deepEqual(normalizeRawUpload({ steps: [{ id: 'A' }, { id: 'a' }] }).map(s => s.spanId), ['A', 'a']);
});

test('rejects nulls, scalars and nested arrays instead of inventing steps', () => {
  for (const value of [null, 5, true, 'sample note', []]) {
    assert.throws(() => normalizeRawUpload({ steps: [{}, value] }), {
      message: 'steps[1] must be an object.',
    });
  }
});

test('preserves envelope and count validation', () => {
  assert.throws(() => normalizeRawUpload({ steps: [] }), /steps\[\] is required/);
  assert.throws(() => normalizeRawUpload({ steps: Array.from({ length: 201 }, () => ({})) }), /Maximum 200 steps/);
});
