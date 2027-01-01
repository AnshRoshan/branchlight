import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeOtlp } from '../src/lib/core.ts';

const span = { traceId: '1'.repeat(32), spanId: '2'.repeat(16), name: 'synthetic step' };

test('explicit and omitted empty OTLP containers carry no spans', () => {
  for (const value of [
    {}, { resourceSpans: [] }, { resourceSpans: [{}] },
    { resourceSpans: [{ resource: { attributes: [] } }, { scopeSpans: [] }] },
    { resourceSpans: [{ scopeSpans: [{}, { scope: { name: 'fixture' } }, { spans: [] }] }] },
    { resourceSpans: [{ instrumentationLibrarySpans: [{ instrumentationLibrary: { name: 'fixture' } }] }] },
  ]) assert.deepEqual(normalizeOtlp(value), []);
});

test('empty groups can surround populated modern or legacy scopes', () => {
  for (const key of ['scopeSpans', 'instrumentationLibrarySpans']) {
    const resources = [{}, { [key]: [{}, { spans: [span] }, { spans: [] }] }, { scopeSpans: [] }];
    const rows = normalizeOtlp({ resourceSpans: resources });
    assert.deepEqual(rows.map(row => [row.traceId, row.spanId, row.name]), [[span.traceId, span.spanId, span.name]]);
  }
});

test('wrong envelopes, broken wrappers and invalid nonempty batches are not empty successes', () => {
  for (const value of [
    null, [], false, { steps: [] }, { spans: [span] }, { resourceSpans: [], steps: [{}] },
    { resourceSpans: {} }, { resourceSpans: [null] }, { resourceSpans: [{ scopeSpans: false }] },
    { resourceSpans: [{ spans: [span] }] }, { resourceSpans: [{ scopeSpans: [null] }] },
    { resourceSpans: [{ scopeSpans: [{ spans: {} }] }] }, { resourceSpans: [{ scopeSpans: [{ spans: [null] }] }] },
    { resourceSpans: [{ resource: [] }] }, { resourceSpans: [{ scopeSpans: [{ scope: [] }] }] },
    { resourceSpans: [{ scopeSpans: [], instrumentationLibrarySpans: [{ spans: [span] }] }] },
    { resourceSpans: [{ scopeSpans: [{ spans: [span] }, { spans: 'wrong' }] }] },
    { resourceSpans: [{ scopeSpans: [{ spans: [span, { name: 'missing IDs' }] }] }] },
  ]) assert.throws(() => normalizeOtlp(value));
});
