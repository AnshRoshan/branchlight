import {test} from 'node:test';
import assert from 'node:assert/strict';
import {buildSpanForest} from '../src/lib/span-forest.ts';
import {filterSpanRows, adjacentMatch} from '../src/lib/span-find.ts';

const span = (id:string, parentSpanId:string|null, name:string, kind='decision', status='ok') =>
  ({id, spanId:id, parentSpanId, name, kind, status, attributes:{private:'never-match-payload'}, output:'never-match-output'});
const forest = buildSpanForest([
  span('leaf','mid','needle','tool','error'), span('other',null,'other'),
  span('sibling','root','other'), span('root',null,'root'), span('mid','root','mid'),
  span('loose','absent','Needle','tool','ok'),
]);

test('literal case-insensitive find retains exactly the resolved ancestors in forest order',()=>{
  const result = filterSpanRows(forest,' nEEdLE ');
  assert.deepEqual(result.rows.map(r=>[r.span.id,r.findMark,r.depth]), [
    ['loose','match',0], ['root','context',0], ['mid','context',1], ['leaf','match',2],
  ]);
  assert.deepEqual(result.matches,[0,3]);
  assert.equal(result.rows[0].linkProblem,'missing-parent');
  assert.equal(result.contexts,2); assert.equal(result.hidden,2);
});
test('only name, kind and status are searchable, without pattern syntax',()=>{
  for(const q of ['never-match-payload','never-match-output','.*','absent','leaf']) {
    assert.equal(filterSpanRows(forest,q).rows.length,0,q);
  }
  assert.equal(filterSpanRows(forest,'TOOL').matches.length,2);
  assert.equal(filterSpanRows(forest,'error').matches.length,1);
});
test('blank search restores the original forest without match markers',()=>{
  const r = filterSpanRows(forest,'  ');
  assert.equal(r.active,false); assert.equal(r.hidden,0);
  assert.deepEqual(r.rows.map(x=>x.span.id),forest.map(x=>x.span.id));
  assert.ok(r.rows.every(x=>x.findMark===null));
});
test('matches that are also ancestors remain matches; suppressed links are not restored',()=>{
  const f=buildSpanForest([span('a','b','alpha'),span('b','a','match'),span('c','b','match')]);
  const r=filterSpanRows(f,'match');
  assert.deepEqual(r.rows.map(x=>x.span.id),['b','c']); assert.equal(r.contexts,0);
  assert.deepEqual(r.matches,[0,1]); assert.equal(r.rows[0].linkProblem,'cycle');
});
test('next/previous wrap, skip ancestor context and tolerate no matches',()=>{
  assert.equal(adjacentMatch([1,3],1,false),3); assert.equal(adjacentMatch([1,3],3,false),1);
  assert.equal(adjacentMatch([1,3],1,true),3); assert.equal(adjacentMatch([1,3],2,true),1);
  assert.equal(adjacentMatch([1],0,false),1); assert.equal(adjacentMatch([],0,false),-1);
});
