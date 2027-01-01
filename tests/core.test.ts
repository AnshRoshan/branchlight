import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeOtlp, analyze, compareRuns } from '../src/lib/core.ts';

test('unknown OTLP attributes survive and missing execution is only flagged when final', () => {
 const input = {resourceSpans:[{resource:{attributes:[{key:'service.name',value:{stringValue:'agent'}}]},scopeSpans:[{spans:[{traceId:'abc',spanId:'a',name:'chat',startTimeUnixNano:'1000000',endTimeUnixNano:'2000000',attributes:[{key:'gen_ai.operation.name',value:{stringValue:'chat'}},{key:'future.attribute',value:{stringValue:'kept'}},{key:'gen_ai.output.messages',value:{stringValue:JSON.stringify([{tool_calls:[{id:'c1',function:{name:'search_kb',arguments:'{}'}}]}])}}]}]}]}]};
 const rows = normalizeOtlp(input);
 assert.equal(rows.length,1);
 assert.equal(rows[0].attributes['future.attribute'],'kept');
 assert.equal(analyze(rows,false).missing.length,0);
 assert.equal(analyze(rows,true).missing[0].toolName,'search_kb');
});
test('invalid optional timestamps do not crash structural pairing',()=>{
 const rows=[{spanId:'a',name:'chat',kind:'decision',operation:'chat',endTime:'not-a-number',attributes:{},output:{tool_calls:[{id:'x',function:{name:'search',arguments:'{}'}}]}},{spanId:'b',name:'tool',kind:'tool',operation:'execute_tool',toolName:'search',startTime:'also-invalid',attributes:{}}];
 assert.equal(analyze(rows,true).calls[0].verdict,'paired');
});
test('comparison flags changed branch and newly unpaired execution evidence',()=>{
 const base={spanId:'chat',name:'chat',kind:'decision',operation:'chat',attributes:{}};
 const a=[{...base,output:{tool_calls:[{id:'c',function:{name:'search',arguments:'{}'}}]}},{spanId:'tool',name:'search',kind:'tool',operation:'execute_tool',toolName:'search',callId:'c',attributes:{}}];
 const b=[{...base,output:{tool_calls:[{id:'c',function:{name:'write',arguments:'{}'}}]}}];
 const kinds=compareRuns(a,b).map(x=>x.type);
 assert.ok(kinds.includes('branch changed'));
 assert.ok(kinds.includes('dne added'));
});
test('comparison identifies changed tool arguments',()=>{
 const a=[{spanId:'1',name:'execute_tool search',kind:'tool',operation:'execute_tool',toolName:'search',attributes:{'gen_ai.tool.call.arguments':'{"q":"a"}'}}];
 const b=[{...a[0],attributes:{'gen_ai.tool.call.arguments':'{"q":"b"}'}}];
 assert.ok(compareRuns(a,b).some(x=>x.type==='args changed'));
});

