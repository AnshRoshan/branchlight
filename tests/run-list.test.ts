import { test } from 'node:test';
import assert from 'node:assert/strict';
import { projectRunList } from '../src/lib/run-list.ts';

const shared = { taskDigest: 'Synthetic task', model: 'Synthetic model', taskHash: 'ABCD',
  output: 'private-output-marker', status: 'pending', dneCount: 0 };
const runs = [
  { ...shared, traceId: 'trace-A', createdAt: '2025-01-01T12:00:00Z' },
  { ...shared, traceId: 'trace-B', createdAt: '2025-01-02T12:00:00Z', status: 'finalized', dneCount: 2 },
  { ...shared, traceId: 'trace-C', createdAt: '2025-01-03T12:00:00Z', status: 'finalized', dneCount: 1 },
];
const ids = (rows: typeof runs) => rows.map(row => row.traceId);
test('lifecycle composes with metadata search and sort; source order is unchanged', () => {
  for (const needle of [' SYNTHETIC TASK ', 'TRACE-', 'Synthetic model', 'abcd']) {
    assert.deepEqual(ids(projectRunList(runs, needle, 'finalized', 'dne')), ['trace-B', 'trace-C']);
  }
  assert.deepEqual(ids(projectRunList(runs, '', 'all', 'newest')), ['trace-C', 'trace-B', 'trace-A']);
  assert.deepEqual(ids(projectRunList(runs, '', 'pending', 'oldest')), ['trace-A']);
  assert.deepEqual(ids(projectRunList(runs, 'trace-b', 'pending', 'oldest')), []);
  assert.deepEqual(ids(projectRunList(runs, 'task trace-a', 'all', 'newest')), ['trace-A']);
  assert.deepEqual(ids(runs), ['trace-A', 'trace-B', 'trace-C']);
});
test('lifecycle is recorded state, not an inferred outcome; query never searches arbitrary payload fields', () => {
  const rows = [{ ...runs[0], status: 'unknown', dneCount: 5 }];
  assert.deepEqual(projectRunList(rows, '', 'pending', 'newest'), []);
  assert.deepEqual(projectRunList(rows, '', 'finalized', 'newest'), []);
  assert.deepEqual(projectRunList(rows, '', 'all', 'newest'), rows);
  assert.deepEqual(projectRunList(runs, 'private-output-marker', 'all', 'newest'), []);
  assert.deepEqual(projectRunList([], '', 'all', 'oldest'), []);
});
