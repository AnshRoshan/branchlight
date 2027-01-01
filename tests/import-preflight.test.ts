import assert from 'node:assert/strict';
import test from 'node:test';
import { MAX_BYTES, preflight } from '../src/lib/import-preflight.ts';
import { normalizeOtlp } from '../src/lib/core.ts';
import { normalizeRawUpload } from '../src/lib/raw-step-validation.ts';

const run = (input: unknown) => preflight(JSON.stringify(input));
const otlp = (items: unknown[]) => ({resourceSpans:[{scopeSpans:[{spans:items}]}]});
const span = (traceId: string, spanId: string) => ({ traceId, spanId });

test('recognizes supported raw inputs without returning contents', () => {
  for (const steps of [[{}, {spanId:'fictional'}], [{id:0}, {id:false}, {id:'FALSE'}], [{id:null,spanId:'alias'}, {id:'',spanId:'ignored'}]]) {
    assert.equal(normalizeRawUpload({steps}).length, steps.length);
    assert.deepEqual(run({steps}), {ok:true,format:'Raw run',steps:steps.length});
  }
});
test('matches #8 server validation on aliases, positional IDs, scalar IDs and non-object entries', () => {
  for (const steps of [[{}, {spanId:'step-1'}], [{id:'x'}, {spanId:'x'}], [{id:5}, {id:'5'}], [{},null],[[]]]) {
    const result=run({steps}); assert.equal(result.ok,false);
    assert.throws(()=>normalizeRawUpload({steps}),{message:result.issue});
  }
});
test('mixed envelopes, nulls, unsupported shapes and malformed JSON do not include input text', () => {
  const marker='fictional-unshown';
  for(const value of ['[', marker, JSON.stringify({[marker]:1}), 'null','[]','{"steps":[],"resourceSpans":[]}']) {
    const result=preflight(value);assert.equal(result.ok,false);assert.ok(!JSON.stringify(result).includes(marker));
  }
  assert.equal(run({steps:[{id:{sample:marker}}]}).ok,false);
});
test('checks byte and inclusive row limits before rendering',()=>{
  const json='{"steps":[{}]}';
  assert.equal(preflight(json.padEnd(MAX_BYTES)).ok,true);
  assert.equal(preflight(json.padEnd(MAX_BYTES+1)).ok,false);
  assert.equal(preflight(JSON.stringify({steps:[{}],input:'é'.repeat(MAX_BYTES/2)})).ok,false);
  assert.equal(run({steps:Array.from({length:200},()=>({}))}).ok,true);
  assert.equal(run({steps:Array.from({length:201},()=>({}))}).ok,false);
  assert.equal(run(otlp(Array.from({length:201},()=>span('a','b')))).ok,false);
});
test('counts unique OTLP traces and in-file repeats per trace across resource scopes',()=>{
  const input={resourceSpans:[
    {scopeSpans:[{spans:[span('first','same'),span('second','same')]},{spans:[]}]},
    {instrumentationLibrarySpans:[{spans:[{trace_id:'first',span_id:'same'},span('second','other')]}]}]};
  assert.deepEqual(run(input),{ok:true,format:'OTLP JSON',resources:2,scopes:3,spans:4,traces:2,repeats:1});
});
test('recognizes no-run OTLP exports with the same wrapper contract as the receiver', () => {
  const cases: [unknown, number, number][] = [
    [{}, 0, 0], [{resourceSpans:[]}, 0, 0], [{resourceSpans:[{}]}, 1, 0], [otlp([]), 1, 1],
    [{resourceSpans:[{resource:{attributes:[]},schemaUrl:'fictional'}, {scopeSpans:[{}, {spans:[]}]}]}, 2, 2],
    [{resourceSpans:[{instrumentationLibrarySpans:[{instrumentationLibrary:{name:'fictional'}}]}]}, 1, 1],
  ];
  for (const [value, resources, scopes] of cases) {
    assert.deepEqual(normalizeOtlp(value), []);
    assert.deepEqual(run(value), {ok:true,format:'OTLP JSON',resources,scopes,spans:0,traces:0,repeats:0});
  }
});

test('counts mixed empty and populated scopes without turning them into separate runs', () => {
  const value = {resourceSpans:[{}, {scopeSpans:[{}, {spans:[span('example','one')]}]}]};
  assert.equal(normalizeOtlp(value).length, 1);
  assert.deepEqual(run(value), {ok:true,format:'OTLP JSON',resources:2,scopes:2,spans:1,traces:1,repeats:0});
});

test('rejects malformed nesting and missing IDs with value-free diagnostics', () => {
  for (const input of [{resourceSpans:null},{resourceSpans:[null]},{resourceSpans:[{resource:[]}]},
    {resourceSpans:[{scopeSpans:null}]},{resourceSpans:[{spans:[]}]},{resourceSpans:[{scopeSpans:[{scope:[]}]}]},
    {resourceSpans:[{scopeSpans:[{spans:[]},{spans:'fictional-id'}]}]},
    {resourceSpans:[{scopeSpans:[], instrumentationLibrarySpans:[]}]},otlp([null]),
    otlp([span('', 'fictional-id')]),otlp([{traceId:'fictional-id'}])]) {
    const result=run(input);
    assert.equal(result.ok,false);assert.equal(result.format,'OTLP JSON');assert.ok(!result.issue.includes('fictional-id'));
    assert.throws(() => normalizeOtlp(input));
  }
  assert.equal(run({steps:[]}).ok, false);
});
