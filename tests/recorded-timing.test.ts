import assert from "node:assert/strict";
import { test } from "node:test";
import { recordedTiming, displayNs } from "../src/lib/recorded-timing.ts";

const view = (spans: unknown[], optIn = false) => recordedTiming({run:{}, spans}, optIn);
const row = (startTime: unknown, endTime: unknown) => ({ startTime, endTime });
test("exact adjacent nanoseconds beyond Number.MAX_SAFE_INTEGER", () => {
  const t = view([row("18446744073709551614", "18446744073709551615"), row("18446744073709551613", "18446744073709551615")]);
  assert.equal(t.extentNs, "2"); assert.equal(t.rows[0].offsetNs, "1"); assert.equal(t.rows[0].endNs, "2");
  assert.equal(t.rows[0].durationNs, "1"); assert.equal(t.rows[0].leftPct, 50); assert.equal(t.rows[0].widthPct, 50);
});
test("overlap is extent, not sum; mixed supported absolute formats share origin", () => {
 const a="2025-01-01T00:00:00.123456789Z", b="1735689600123456790", c="1735689600123456795";
 const t=view([row(a,c),row(b,c)]);
 assert.equal(t.extentNs,"6"); assert.equal(t.rows[1].durationNs,"5");
});
test("missing, unsupported and reversed endpoints do not contaminate bounds", () => {
 const t=view([row(null,undefined),row(1700000000000,""),row("2025-02-30T00:00:00Z",null),row("18446744073709551616","100"),row("2025-01-01T00:01:00Z","2025-01-01T00:00:00Z")]);
 assert.equal(t.extentNs,null); assert.equal(t.plotted,0);
 assert.deepEqual(t.rows.map(r=>r.issue),["missing start; missing end","unsupported start; missing end","unsupported start; missing end","unsupported start; unsupported end","end before start"]);
});
test("short decimals need a deliberate unit choice; legitimate zero interval is a point", () => {
 assert.equal(view([row("0","0")]).extentNs,null);
 const p=view([row("0","0")],true); assert.equal(p.extentNs,"0"); assert.equal(p.rows[0].durationNs,"0"); assert.equal(p.rows[0].leftPct,0);
 assert.equal(view([row("1.7e18","01")],true).plotted,0);
});
test("UTC dates are strict including fractional precision; support pre-epoch", () => {
 assert.equal(view([row("1969-12-31T23:59:59.999999999Z","1970-01-01T00:00:00Z")]).extentNs,"1");
 for(const x of ["2025-01-01T00:00:00.1234567890Z","2025-01-01T24:00:00Z","2025-01-01T00:00:00","02/01/2025"]) assert.equal(view([row(x,x)]).plotted,0);
});
test("projection omits arbitrary fields/values; format exact display units", () => {
 const t=view([{...row(null,null),name:"Fictional-Detail",attributes:{"Fictional-Detail":true},kind:"Fictional-Detail"}]); assert.ok(!JSON.stringify(t).includes("Fictional-Detail"));
 assert.deepEqual(["0","1000","2000000","1000000000","1000000001",null].map(displayNs),["0 ns","1 µs","2 ms","1 s","1000000001 ns","—"]);
});
test("reject wrong shape, over-cap or malformed rows; empty export not a zero interval", () => {
 for(const o of [null, {steps:[]}, {schema:"branchlight.diagnostic.v1",spans:[]}, {run:{},spans:Array(501).fill({})}, {run:{},spans:[null]}]) assert.throws(()=>recordedTiming(o));
 assert.deepEqual(view([]),{extentNs:null,plotted:0,rows:[]});
});
