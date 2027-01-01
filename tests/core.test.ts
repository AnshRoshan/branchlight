import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeOtlp, normalizeRaw, analyze, compareRuns, observedKind, observedError, type SpanInput } from '../src/lib/core.ts';

test('unknown OTLP attributes survive and missing execution is only flagged when final', () => {
 const input = {resourceSpans:[{resource:{attributes:[{key:'service.name',value:{stringValue:'agent'}}]},scopeSpans:[{spans:[{traceId:'abc',spanId:'a',name:'chat',startTimeUnixNano:'1000000',endTimeUnixNano:'2000000',attributes:[{key:'gen_ai.operation.name',value:{stringValue:'chat'}},{key:'future.attribute',value:{stringValue:'kept'}},{key:'gen_ai.output.messages',value:{stringValue:JSON.stringify([{tool_calls:[{id:'c1',function:{name:'search_kb',arguments:'{}'}}]}])}}]}]}]}]};
 const rows = normalizeOtlp(input);
 assert.equal(rows.length,1);
 assert.equal(rows[0].attributes['future.attribute'],'kept');
 assert.equal(analyze(rows,false).missing.length,0);
 assert.equal(analyze(rows,true).missing[0].toolName,'search_kb');
});
test('invalid optional timestamps do not crash structural pairing',()=>{
 const rows=[{spanId:'a',name:'chat',kind:'decision',operation:'chat',endTime:'not-a-number',attributes:{},output:{tool_calls:[{id:'x',function:{name:'search',arguments:'{}'}}]}},{spanId:'b',name:'tool',kind:'tool',operation:'execute_tool',toolName:'search',callId:'x',startTime:'also-invalid',attributes:{}}];
 assert.equal(analyze(rows,true).calls[0].verdict,'paired');
});
test('comparison flags changed branch and newly unpaired execution evidence',()=>{
 const base={spanId:'chat',name:'chat',kind:'decision',operation:'chat',attributes:{}};
 const a=[{...base,output:{tool_calls:[{id:'c',function:{name:'search',arguments:'{}'}}]}},{spanId:'tool',name:'search',kind:'tool',operation:'execute_tool',toolName:'search',callId:'c',attributes:{}}];
 const b=[{...base,output:{tool_calls:[{id:'c',function:{name:'write',arguments:'{}'}}]}}];
 const kinds=compareRuns(a,b,{aFinalized:true,bFinalized:true}).map(x=>x.type);
 assert.ok(kinds.includes('branch changed'));
 assert.ok(kinds.includes('dne added'));
});
test('comparison identifies changed tool arguments',()=>{
 const a=[{spanId:'1',name:'execute_tool search',kind:'tool',operation:'execute_tool',toolName:'search',attributes:{'gen_ai.tool.call.arguments':'{"q":"a"}'}}];
 const b=[{...a[0],attributes:{'gen_ai.tool.call.arguments':'{"q":"b"}'}}];
 assert.ok(compareRuns(a,b).some(x=>x.type==='args changed'));
});



// All witnesses below use fictional traces and never call a provider.
const declare=(spanId='declare',id:string|null='c',name='search',extra:Partial<SpanInput>={}):SpanInput=>({
 spanId,name:'chat',kind:'decision',operation:'chat',attributes:{},
 output:{tool_calls:[{...(id===null?{}:{id}),function:{name,arguments:'{}'}}]},...extra
});
const tool=(spanId='exec',id:string|null='c',name='search',extra:Partial<SpanInput>={}):SpanInput=>({
 spanId,name:'execute_tool '+name,kind:'tool',operation:'execute_tool',toolName:name,callId:id,attributes:{},status:'ok',...extra
});
const complete={aFinalized:true,bFinalized:true};

test('raw failed tool remains an observed attempt, separate from success',()=>{
 const rows=normalizeRaw({steps:[
  {id:'d',operation:'chat',output:{tool_calls:[{id:'c',function:{name:'search'}}]}},
  {id:'e',operation:'execute_tool',toolName:'search',callId:'c',status:2}
 ]});
 assert.equal(rows[1].kind,'tool');
 assert.equal(rows[1].status,'error');
 const analysis=analyze(rows,true);
 assert.equal(analysis.calls[0].verdict,'paired');
 assert.deepEqual(analysis.calls[0].executionSpanIds,['e']);
 assert.deepEqual(analysis.calls[0].failedExecutionSpanIds,['e']);
 assert.equal(analysis.missing.length,0);
});

test('OTLP ERROR enum and numeric status both preserve the tool operation',()=>{
 for(const code of [2,'2','STATUS_CODE_ERROR']){
  const attr=(key:string,stringValue:string)=>({key,value:{stringValue}});
  const rows=normalizeOtlp({resourceSpans:[{scopeSpans:[{spans:[
   {traceId:'test',spanId:'d',name:'chat',attributes:[attr('gen_ai.operation.name','chat'),attr('gen_ai.output.messages',JSON.stringify([{tool_calls:[{id:'c',function:{name:'search'}}]}]))]},
   {traceId:'test',spanId:'e',name:'execute_tool search',attributes:[attr('gen_ai.tool.name','search'),attr('gen_ai.tool.call.id','c')],status:{code}}
  ]}]}]});
  assert.equal(rows[1].kind,'tool');
  assert.equal(rows[1].status,'error');
  assert.deepEqual(analyze(rows,true).calls[0].failedExecutionSpanIds,['e']);
 }
});

test('legacy stored error-kind tool aligns with a successful attempt',()=>{
 const failed=tool('err','c','search',{kind:'error',status:'2'});
 assert.equal(observedKind(failed),'tool');
 assert.equal(observedError(failed),true);
 assert.equal(analyze([declare(),failed],true).calls[0].verdict,'paired');
 assert.deepEqual(analyze([declare(),failed],true).calls[0].failedExecutionSpanIds,['err']);
 const diff=compareRuns([declare(),tool()],[declare(),failed],complete);
 assert.ok(diff.some(x=>x.type==='status changed'));
 assert.ok(!diff.some(x=>['dne added','inserted','deleted'].includes(x.type)));
});

test('pending runs show positive exact observations and leave other declarations unresolved',()=>{
 const result=analyze([declare(),declare('d2','other','write'),tool()],false);
 assert.equal(result.calls[0].verdict,'paired');
 assert.equal(result.calls[1].verdict,'unresolved');
 assert.equal(result.missing.length,0);
});

test('both runs must be explicitly finalized before absence-dependent differences',()=>{
 const a=[declare(),tool()],b=[declare()];
 for(const context of [{},{aFinalized:true,bFinalized:false},{aFinalized:false,bFinalized:true},{aFinalized:false,bFinalized:false}]){
  const diff=compareRuns(a,b,context);
  assert.ok(diff.some(x=>x.type==='incomplete evidence'));
  assert.ok(diff.some(x=>x.type==='observed only in A'));
  assert.ok(!diff.some(x=>['dne added','inserted','deleted'].includes(x.type)));
 }
 const final=compareRuns(a,b,complete);
 assert.ok(final.some(x=>x.type==='deleted'));
 assert.ok(final.some(x=>x.type==='dne added'));
});

test('truncated final runs never imply absence based on the truncated prefix',()=>{
 const many=Array.from({length:501},(_,i)=>tool('step-'+i,null,'other'));
 const diff=compareRuns([declare(),tool()],[declare(),...many],complete);
 assert.ok(diff.some(x=>x.type==='truncated'));
 assert.ok(diff.some(x=>x.type==='incomplete evidence'));
 assert.ok(!diff.some(x=>['dne added','inserted','deleted'].includes(x.type)));
});

test('allowlist suppresses only missing finalized declarations and is not proof of execution',()=>{
 const pending=analyze([declare()],false,['search']);
 assert.equal(pending.calls[0].verdict,'unresolved');
 const final=analyze([declare()],true,['search']);
 assert.equal(final.calls[0].verdict,'suppressed');
 assert.equal(final.missing.length,0);
 assert.deepEqual(final.calls[0].executionSpanIds,[]);
 assert.match(final.calls[0].explanation,/not execution evidence/i);
 assert.equal(analyze([declare(),tool()],true,['search']).calls[0].verdict,'paired');
 assert.ok(!compareRuns([declare(),tool()],[declare()],{...complete,allowlist:['search']}).some(x=>x.type==='dne added'));
});

test('same tool with contradictory known IDs cannot be paired',()=>{
 const x=analyze([declare(),tool('e','other')],true);
 assert.equal(x.calls[0].verdict,'declared_not_executed');
 assert.equal(x.missing.length,1);
});

test('same-name evidence with one ID missing remains ambiguous, even on a finalized run',()=>{
 for(const rows of [[declare(),tool('e',null)],[declare('d',null),tool()]]){
  const x=analyze(rows,true);
  assert.equal(x.calls[0].verdict,'ambiguous');
  assert.equal(x.missing.length,0);
  assert.deepEqual(x.calls[0].executionSpanIds,[]);
 }
});

test('name-only heuristic is explicitly labeled and cannot consume an exact-ID match',()=>{
 const heuristic=analyze([declare('d',null),tool('e',null)],true);
 assert.equal(heuristic.calls[0].verdict,'paired_by_name');
 assert.deepEqual(heuristic.calls[0].executionSpanIds,['e']);
 const x=analyze([declare('weak',null),declare('exact','c'),tool('e','c')],true);
 assert.equal(x.calls[0].verdict,'ambiguous');
 assert.equal(x.calls[1].verdict,'paired');
 assert.deepEqual(x.calls[1].executionSpanIds,['e']);
});

test('multiple same-ID retries for one declaration are observed, but competing declarations stay ambiguous',()=>{
 const failed=tool('first','c','search',{status:'error'});
 const retried=analyze([declare(),failed,tool('retry')],true);
 assert.deepEqual(retried.calls[0].executionSpanIds,['first','retry']);
 assert.deepEqual(retried.calls[0].failedExecutionSpanIds,['first']);
 const competing=analyze([declare('d1'),declare('d2'),tool()],true);
 assert.ok(competing.calls.every(c=>c.verdict==='ambiguous'));
 assert.equal(competing.missing.length,0);
});

test('known timestamp conflict prevents pairing while absent or malformed times do not crash exact ID evidence',()=>{
 for(const [endTime,startTime] of [['200','100'],['2027-01-01T00:00:02Z','2027-01-01T00:00:01Z']]){
  const x=analyze([declare('d','c','search',{endTime}),tool('e','c','search',{startTime})],true);
  assert.equal(x.calls[0].verdict,'ambiguous');
  assert.equal(x.missing.length,0);
 }
 const x=analyze([declare('d','c','search',{endTime:'200'}),tool('e','c','search',{startTime:'201'})],true);
 assert.equal(x.calls[0].verdict,'paired');
});

test('a known execution from another trace is never borrowed',()=>{
 const x=analyze([declare('d','c','search',{traceId:'a'}),tool('e','c','search',{traceId:'b'})],true);
 assert.equal(x.calls[0].verdict,'declared_not_executed');
 assert.equal(x.missing.length,1);
});
