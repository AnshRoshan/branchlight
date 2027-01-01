import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildSpanForest, MAX_INDENT, selectionForRun } from '../src/lib/span-forest.ts';

const span = (spanId: string, parentSpanId: string | null = null, id = spanId) =>
  Object.freeze({ id, spanId, parentSpanId });
const project = (input: ReturnType<typeof span>[]) =>
  buildSpanForest(input).map(({ span: s, depth, linkProblem }) => [s.id, depth, linkProblem]);

test('reversed batches, multiple roots and stable peers produce a parent-first forest', () => {
  const a = span('z'), b = span('c', 'z'), c = span('a', 'c'), d = span('b', 'z'), e = span('x');
  const expected = [['x',0,null],['z',0,null],['b',1,null],['c',1,null],['a',2,null]];
  for (const input of [[c,b,a,d,e], [e,d,a,b,c], [a,e,d,b,c]]) {
    const original = [...input];
    assert.deepEqual(project(input), expected);
    assert.deepEqual(input, original);
  }
});
test('missing parent is explicit, but can arrive in a later batch', () => {
  const child = span('a', 'y'), leaf = span('b', 'a');
  assert.deepEqual(project([leaf,child]), [['a',0,'missing-parent'],['b',1,null]]);
  assert.deepEqual(project([leaf,child,span('y')]), [['y',0,null],['a',1,null],['b',2,null]]);
});
test('self- and multi-node cycles surface each row once without inventing a root', () => {
  const input = [span('a','x'), span('x','z'), span('z','x'), span('b','b')];
  assert.deepEqual(project(input), [['b',0,'cycle'],['x',0,'cycle'],['a',1,null],['z',0,'cycle']]);
  assert.deepEqual(project(input), project([...input].reverse()));
});
test('duplicate recorded parent IDs do not create arbitrary nesting', () => {
  const input = [span('x',null,'2'),span('b','x','3'),span('x',null,'1')];
  assert.deepEqual(project(input), [['3',0,'ambiguous-parent'],['1',0,null],['2',0,null]]);
});
test('deep chain retains every row beyond visual indentation cap', () => {
  const spans = Array.from({ length:500 }, (_,i) => span(String(i), i ? String(i-1) : null));
  const rows = buildSpanForest(spans.reverse());
  assert.deepEqual(rows.map(row=>row.depth), Array.from({length:500},(_,i)=>i));
  assert.ok(rows[499].depth > MAX_INDENT);
});
test('selection follows stored span identity across reorder, but resets if removed or run changes', () => {
  const rows = [span('c','b'),span('b','a')];
  const saved = selectionForRun('r', rows, null);
  assert.deepEqual(saved, {runId:'r',rowId:'b'});
  rows.push(span('a'));
  assert.deepEqual(selectionForRun('r', rows, saved), saved);
  assert.deepEqual(selectionForRun('r', [span('z')], saved), {runId:'r',rowId:'z'});
  assert.deepEqual(selectionForRun('other', rows, saved), {runId:'other',rowId:'a'});
  assert.equal(selectionForRun('other', [], saved), null);
});

