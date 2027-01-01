import test from "node:test";
import assert from "node:assert/strict";
import {diagnosticReport} from "../src/lib/diagnostic-report.ts";
import {compareReports, summarizeReport, parseReportText, INVALID_REPORT, MAX_REPORT_BYTES} from "../src/lib/report-comparison.ts";

const fixture = () => diagnosticReport({run:{status:"pending"}, spans:[
  {spanId:"fiction-1",parentSpanId:null, kind:"decision", status:"ok"},
  {spanId:"fiction-2",parentSpanId:"fiction-1",kind:"tool",status:"error"},
]});
const invalid = (v: unknown) => assert.throws(()=>summarizeReport(v), {message:INVALID_REPORT});
test("producer v1 output, pending, unknown, zero totals and signed count changes", () => {
  const before = summarizeReport(fixture());
  const after = parseReportText(JSON.stringify(diagnosticReport({run:{},spans:[]})));
  const diff = compareReports(before, after);
  assert.deepEqual(diff.totals,{before:2,after:0,delta:-2});
  assert.deepEqual(diff.states,{before:"pending",after:"unknown"});
  const tool = diff.groups.find(g=>g.key==="category")!.rows.find(r=>r.label==="tool");
  assert.deepEqual(tool,{label:"tool",before:1,after:0,delta:-1});
  for (const group of diff.groups) assert.equal(group.rows.reduce((n,r)=>n+r.before,0),2);
  assert.ok(!JSON.stringify(diff).includes("fiction-"));
});
test("renumbering references and permuting spans cannot change aggregate results", () => {
  const base = fixture();
  const reordered = {...base,spans:base.spans.toReversed().map(row=>({...row,ref:3-row.ref,parentRef:row.parentRef===null?null:3-row.parentRef}))};
  assert.deepEqual(summarizeReport(base),summarizeReport(reordered));
  assert.ok(compareReports(summarizeReport(base),summarizeReport(reordered)).groups.every(g=>g.rows.every(r=>r.delta===0)));
});
test("reject wrong version, count, raw export or extra fields with value-free errors", () => {
  const b=fixture();
  for(const v of [null, {run:{},spans:[]}, {...b,schema:"v2"}, {...b,runState:"other"}, {...b,spanCount:3},
    {...b,extra:"fiction"}, {...b,spans:[{...b.spans[0],raw:"fiction"},b.spans[1]]}]) invalid(v);
});
test("reject bad row categories, references, duplicate ordinals and arrays above cap", () => {
  const b=fixture();
  for(const patch of [{parent:"invalid"},{parentRef:1},{category:"other-value"},{outcome:"timeout"},
    {durationBucket:"fast"},{ref:2},{ref:0},{ref:1.5},{parent:"recorded",parentRef:null},{parent:"recorded",parentRef:3}])
    invalid({...b,spans:[{...b.spans[0],...patch},b.spans[1]]});
  invalid({...b,spanCount:501,spans:Array(501).fill(b.spans[0])});
});
test("canonical upper bound and byte limits", () => {
  const b=fixture(), rows=Array.from({length:500},(_,i)=>({...b.spans[0],ref:i+1}));
  assert.equal(summarizeReport({...b,spanCount:500,spans:rows}).total,500);
  for(const text of ["", "[", "x".repeat(MAX_REPORT_BYTES+1), "é".repeat(MAX_REPORT_BYTES/2+1)])
    assert.throws(()=>parseReportText(text),{message:INVALID_REPORT});
});
