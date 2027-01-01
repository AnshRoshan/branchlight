import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { diagnosticReport as report, INVALID_EXPORT } from "../src/lib/diagnostic-report.ts";

const marker = "not-for-the-report-FICTIONAL";
const base = { run: {status:"finalized", id:marker, projectId:marker, traceId:marker, taskDigest:marker,
  taskHash:marker, framework:marker, createdAt:marker, startedAt:marker}, project:{id:marker, name:marker, ownerId:marker, allowlist:[marker]},
  analysis:{calls:[{callId:marker, verdict:marker, raw:{content:marker}}]}, notes:marker };
const row = {id:marker, runId:marker, spanId:marker, parentSpanId:null, operation:marker, name:marker, toolName:marker,
  callId:marker, model:marker, startTime:marker, endTime:marker, status:marker, kind:marker, attributes:{[marker]:marker}, output:{tool_calls:[marker]}};
test("only a versioned allowlist crosses the serialization boundary", () => {
  const result = report({...base, spans:[row, {...row, spanId:marker+"-b", parentSpanId:marker, kind:"tool", status:"error"}]});
  assert.deepEqual(result,{schema:"branchlight.diagnostic.v1",runState:"finalized",spanCount:2,spans:[
    {ref:1,parent:"root",parentRef:null,category:"unknown",outcome:"unknown",durationBucket:"unknown"},
    {ref:2,parent:"recorded",parentRef:1,category:"tool",outcome:"error",durationBucket:"unknown"}
  ]});
  assert.ok(!JSON.stringify(result).includes(marker));
});
test("out-of-order, unresolved, ambiguous, and cyclic links describe recorded data, not guesses", () => {
  const spans = [
    {spanId:"c",parentSpanId:"p"},{spanId:"p",parentSpanId:"c"},
    {spanId:"a",parentSpanId:"absent"},{spanId:"b",parentSpanId:"dup"},
    {spanId:"dup",parentSpanId:null},{spanId:"dup"},
  ];
  assert.deepEqual(report({...base,spans}).spans.map(s => [s.parent,s.parentRef]),[
    ["recorded",2],["recorded",1],["not-recorded",null],["ambiguous",null],["root",null],["unknown",null]]);
});
test("durations are coarse and unknowns stay unknown", () => {
  const ranges = [
    ["1700000000000000000","1700000000010000000","10–<100ms"],
    ["2026-01-01T00:00:00Z","2026-01-01T00:00:02.000Z","1–<10s"],
    ["2026-02-30T00:00:00Z","2026-03-11T00:00:00Z","unknown"],
    ["1700000000000000001","1700000000000000000","unknown"],["100","300","unknown"],
  ];
  for(const [startTime,endTime,expected] of ranges)
    assert.equal(report({...base,spans:[{startTime,endTime}]}).spans[0].durationBucket,expected);
  assert.equal(report({run:{status:marker},spans:[]}).runState,"unknown");
  assert.equal(report({run:{status:"pending"},spans:[]}).runState,"pending");
});
test("bounded, known export shape required", () => {
  for(const input of [null,{}, {run:[],spans:[]}, {...base,spans:[null]}, {...base,spans:Array(501).fill(row)}])
    assert.throws(() => report(input), {message:INVALID_EXPORT});
  assert.equal(report({...base,spans:Array(500).fill(row)}).spanCount,500);
});
const script = fileURLToPath(new URL("../scripts/diagnostic-report.mts", import.meta.url));
test("offline CLI emits versioned JSON and never copies malformed input into stderr", () => {
  const ok = spawnSync(process.execPath,[script],{input:JSON.stringify({...base,spans:[row]}),encoding:"utf8"});
  assert.equal(ok.status,0); assert.deepEqual(JSON.parse(ok.stdout),report({...base,spans:[row]}));
  for(const input of [marker,"{", '["'+marker+'"]']) {
    const bad = spawnSync(process.execPath,[script],{input,encoding:"utf8"});
    assert.equal(bad.status,1); assert.equal(bad.stdout,"");
    assert.ok(!bad.stderr.includes(marker)); assert.ok(bad.stderr.includes(INVALID_EXPORT));
  }
});
