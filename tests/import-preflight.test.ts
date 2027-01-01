import assert from 'node:assert/strict';
import test from 'node:test';
import { MAX_BYTES, preflight } from '../src/lib/import-preflight.ts';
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
test('rejects empty groups, malformed nesting, and missing IDs with value-free diagnostics',()=>{
  for (const input of [{resourceSpans:[]},{resourceSpans:[{}]}, {resourceSpans:[{scopeSpans:[{}]}]},otlp([]),otlp([null]),otlp([span('', 'fictional-id')]),otlp([{traceId:'fictional-id'}])]) {
    const r=run(input);assert.equal(r.ok,false);assert.equal(r.format,'OTLP JSON');assert.ok(!r.issue.includes('fictional-id'));
  }
});
