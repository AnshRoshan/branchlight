import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { analyze, normalizeOtlp } from '../src/lib/core.ts';

function batch(name) {
  const file = new URL(`../examples/otlp-split/${name}.json`, import.meta.url);
  return normalizeOtlp(JSON.parse(readFileSync(file, 'utf8')));
}
const first = batch('01-declarations');
const second = batch('02-execution');
const rows = [...first, ...second];

test('the example batches are distinct spans of one fictional OTLP trace', () => {
  assert.deepEqual([first.length, second.length], [2, 1]);
  const [agent, decision, execution] = rows;
  assert.equal(agent.traceId, 'f17c7100000000000000000000000001');
  assert.equal(new Set(rows.map(s => s.traceId)).size, 1);
  assert.equal(new Set(rows.map(s => s.spanId)).size, 3);
  for (const row of rows) {
    assert.match(row.spanId, /^[a-f0-9]{16}$/);
    assert.equal(row.attributes['service.name'], 'fictional-lantern-archive');
    assert.match(row.startTime, /^\d{19}$/);
    assert.match(row.endTime, /^\d{19}$/);
    assert.ok(BigInt(row.startTime) < BigInt(row.endTime));
  }
  assert.equal(agent.parentSpanId, null);
  assert.deepEqual([decision.parentSpanId, execution.parentSpanId], [agent.spanId, agent.spanId]);
});

test('appending the late execution gives exact evidence without premature warnings', () => {
  const before = analyze(first, false);
  assert.deepEqual(before.calls.map(c => c.verdict), ['unresolved', 'unresolved']);
  assert.deepEqual(before.missing, []);

  const after = analyze(rows, false);
  assert.deepEqual(after.calls.map(c => [c.toolName, c.callId, c.verdict, c.executionSpanIds]), [
    ['read_card', 'call-read', 'paired', [second[0].spanId]],
    ['stamp_card', 'call-stamp', 'unresolved', []],
  ]);
  assert.deepEqual(after.missing, []);
});

test('finalization flags only the declaration without recorded evidence', () => {
  const final = analyze(rows, true);
  assert.deepEqual(final.calls.map(c => c.verdict), ['paired', 'declared_not_executed']);
  assert.deepEqual(final.missing.map(c => c.callId), ['call-stamp']);
});
