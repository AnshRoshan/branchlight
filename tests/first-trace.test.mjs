import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { analyze, normalizeRaw } from '../src/lib/core.ts';

const fixture = JSON.parse(readFileSync(new URL('../public/examples/field-notes.json', import.meta.url), 'utf8'));

test('downloadable walkthrough has two children belonging to the same root', () => {
  const rows = normalizeRaw(fixture);
  assert.equal(rows.length, 3);
  assert.equal(rows[0].parentSpanId, null);
  assert.deepEqual(rows.slice(1).map(s => s.parentSpanId), [rows[0].spanId, rows[0].spanId]);
  assert.ok(rows.every(s => s.traceId === fixture.traceId));
});

test('fictional finalized raw trace contains one matched call and one missing record', () => {
  const report = analyze(normalizeRaw(fixture), true);
  assert.deepEqual(report.calls.map(c => [c.callId, c.verdict]), [
    ['call-index', 'paired'], ['call-note', 'declared_not_executed']
  ]);
  assert.deepEqual(report.missing.map(c => c.toolName), ['read_note']);
});
