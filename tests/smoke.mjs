import assert from 'node:assert/strict';
import { readFileSync,writeFileSync,mkdirSync } from 'node:fs';
const base=process.env.BASE_URL??'http://127.0.0.1:3000';
const evidence=[];
async function req(path,{method='GET',body,cookie,key,raw=false}={}){const headers={};if(body!==undefined)headers['content-type']='application/json';if(cookie)headers.cookie=cookie;if(key)headers.authorization=`Bearer ${key}`;const res=await fetch(base+path,{method,headers,body:body===undefined?undefined:raw?body:JSON.stringify(body)});const text=await res.text();let data;try{data=JSON.parse(text)}catch{data=text}return {status:res.status,data,cookie:res.headers.get('set-cookie')?.split(';')[0]??'',headers:res.headers}}
const stamp=Date.now();const credential={email:`smoke-${stamp}@example.test`,password:'correct-horse-battery-staple'};
let r=await req('/api/workspace');assert.equal(r.status,401);evidence.push({journey:'unauthenticated workspace',status:r.status,response:r.data});
r=await req('/api/auth',{method:'POST',body:{action:'signup',...credential}});assert.equal(r.status,200);const owner=r.cookie;evidence.push({journey:'signup',status:r.status,response:r.data});
r=await req('/api/workspace',{method:'POST',cookie:owner,body:{action:'create',name:'Smoke project'}});assert.equal(r.status,200);const projectId=r.data.id,key=r.data.key;evidence.push({journey:'create project',status:r.status,response:{id:projectId,key:'[redacted]'}});
r=await req('/api/ingest/raw?projectId='+projectId,{method:'POST',cookie:owner,body:readFileSync('tests/fixtures/run-a.json','utf8'),raw:true});assert.equal(r.status,201);assert.equal(r.data.created,1);evidence.push({journey:'raw upload A',status:r.status,response:r.data});
r=await req('/api/ingest/raw',{method:'POST',key,body:readFileSync('tests/fixtures/run-b.json','utf8'),raw:true});assert.equal(r.status,201);evidence.push({journey:'key upload B',status:r.status,response:r.data});
r=await req('/api/ingest/raw',{method:'POST',key,body:readFileSync('tests/fixtures/run-b.json','utf8'),raw:true});assert.equal(r.status,200);assert.equal(r.data.duplicates,1);evidence.push({journey:'idempotent duplicate',status:r.status,response:r.data});
r=await req('/api/workspace?action=runs&projectId='+projectId,{cookie:owner});assert.equal(r.data.runs.length,2);const a=r.data.runs.find(x=>x.traceId==='smoke-trace-a'),b=r.data.runs.find(x=>x.traceId==='smoke-trace-b');assert.equal(b.dneCount,1);evidence.push({journey:'runs list',status:r.status,response:{count:r.data.runs.length,unpaired:b.dneCount,taskHashesMatch:a.taskHash===b.taskHash}});
r=await req('/api/workspace?action=run&id='+b.id,{cookie:owner});assert.equal(r.data.analysis.missing[0].toolName,'refund_status');assert.equal(r.data.spans[0].attributes['future.semconv.key'],'preserved');evidence.push({journey:'trace and raw attribute',status:r.status,response:{spans:r.data.spans.length,missing:r.data.analysis.missing.length,unknownAttribute:r.data.spans[0].attributes['future.semconv.key']}});
r=await req(`/api/workspace?action=diff&a=${a.id}&b=${b.id}`,{cookie:owner});assert.equal(r.status,200);assert.ok(r.data.differences.some(x=>x.type==='model changed'));assert.ok(r.data.differences.some(x=>x.type==='dne added'));evidence.push({journey:'same-task diff',status:r.status,response:{types:r.data.differences.map(x=>x.type)}});
r=await req('/api/workspace',{method:'POST',cookie:owner,body:{action:'allowlist',projectId,tool:'refund_status'}});assert.equal(r.status,200);r=await req('/api/workspace?action=run&id='+b.id,{cookie:owner});assert.equal(r.data.analysis.missing.length,0);assert.equal(r.data.analysis.calls[0].verdict,'suppressed');evidence.push({journey:'auditable suppression',status:r.status,response:{verdict:r.data.analysis.calls[0].verdict}});
r=await req('/api/workspace?action=export&id='+b.id,{cookie:owner});assert.equal(r.status,200);evidence.push({journey:'export',status:r.status,response:{spans:r.data.spans.length}});
r=await req('/api/ingest/raw',{method:'POST',key,body:'not-json',raw:true});assert.equal(r.status,400);evidence.push({journey:'invalid payload',status:r.status,response:r.data});
r=await req('/api/ingest/raw',{method:'POST',key,body:'x'.repeat(1048577),raw:true});assert.equal(r.status,413);evidence.push({journey:'oversized upload',status:r.status,response:r.data});
r=await req('/api/ingest/raw',{method:'POST',key:'bl_pk_invalid',body:{steps:[{id:'1',name:'x'}]}});assert.equal(r.status,401);evidence.push({journey:'bad ingest key',status:r.status,response:r.data});
const outsider=await req('/api/auth',{method:'POST',body:{action:'signup',email:`other-${stamp}@example.test`,password:credential.password}});assert.equal(outsider.status,200);r=await req('/api/workspace?action=run&id='+b.id,{cookie:outsider.cookie});assert.equal(r.status,404);evidence.push({journey:'cross-owner run ID',status:r.status,response:r.data});
r=await req('/api/workspace',{method:'POST',cookie:owner,body:{action:'rotate',projectId}});assert.equal(r.status,200);r=await req('/api/ingest/raw',{method:'POST',key,body:{steps:[{id:'1',name:'x'}]}});assert.equal(r.status,401);evidence.push({journey:'revoked key',status:r.status,response:r.data});
r=await req('/api/workspace',{method:'POST',cookie:owner,body:{action:'deleteRun',projectId,id:b.id}});assert.equal(r.status,200);r=await req('/api/workspace?action=run&id='+b.id,{cookie:owner});assert.equal(r.status,404);evidence.push({journey:'delete run',status:r.status,response:r.data});
// A successful OTLP/HTTP JSON trace export has no application metadata.
function assertOtlpSuccess(response) {
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type') ?? '', /^application\/json(?:;|$)/i);
  assert.deepEqual(response.data, {});
}
const otlpKey=(await req('/api/workspace',{method:'POST',cookie:owner,body:{action:'rotate',projectId}})).data.key;
const traceId='f'.repeat(32);
const otlp={resourceSpans:[{scopeSpans:[{spans:[{traceId:traceId,spanId:'0000000000000001',name:'chat',attributes:[{key:'gen_ai.operation.name',value:{stringValue:'chat'}},{key:'gen_ai.output.messages',value:{stringValue:JSON.stringify([{tool_calls:[{id:'c1',function:{name:'search',arguments:'{}'}}]}])}}]}]}]}]};
r=await req('/api/ingest/otlp',{method:'POST',key:otlpKey,body:otlp});assertOtlpSuccess(r);
const second={resourceSpans:[{scopeSpans:[{spans:[{traceId:traceId,spanId:'0000000000000002',parentSpanId:'0000000000000001',name:'execute_tool other',attributes:[{key:'gen_ai.operation.name',value:{stringValue:'execute_tool'}},{key:'gen_ai.tool.name',value:{stringValue:'other'}}]}]}]}]};
r=await req('/api/ingest/otlp',{method:'POST',key:otlpKey,body:second});assertOtlpSuccess(r);
r=await req('/api/ingest/otlp',{method:'POST',key:otlpKey,body:second});assertOtlpSuccess(r);
const list=await req('/api/workspace?action=runs&projectId='+projectId,{cookie:owner});const pending=list.data.runs.find(x=>x.traceId===traceId);assert.equal(pending.status,'pending');assert.equal(pending.nodeCount,2);assert.equal(pending.dneCount,0);r=await req('/api/workspace',{method:'POST',cookie:owner,body:{action:'finalize',projectId,id:pending.id}});assert.equal(r.status,200);const final=await req('/api/workspace?action=run&id='+pending.id,{cookie:owner});assert.equal(final.data.run.status,'finalized');assert.equal(final.data.analysis.missing.length,1);
r=await req('/api/ingest/otlp',{method:'POST',key:otlpKey,body:second});assert.equal(r.status,409);assert.equal(r.data.error?.code,'finalized');
evidence.push({journey:'OTLP pending to finalized',status:final.status,response:{before:0,after:final.data.analysis.missing.length}});
// Same-task synthetic evidence, exercised only against an explicitly started
// local disposable instance. A failed observed tool is not a missing tool.
const freshKey=(await req('/api/workspace',{method:'POST',cookie:owner,body:{action:'rotate',projectId}})).data.key;
const evidenceTask='Inspect fictional order record';
const observedId='observed-failure-'+stamp, incompleteId='incomplete-'+stamp;
const callOutput={tool_calls:[{id:'test-call',function:{name:'synthetic_tool',arguments:'{}'}}]};
r=await req('/api/ingest/raw',{method:'POST',key:freshKey,body:{traceId:observedId,input:evidenceTask,steps:[
{ id:'declare',name:'chat',operation:'chat',output:callOutput },
{ id:'attempt',name:'execute_tool synthetic_tool',operation:'execute_tool',toolName:'synthetic_tool',callId:'test-call',status:'error' }
]}});
assert.equal(r.status,201);
r=await req('/api/ingest/otlp',{method:'POST',key:freshKey,body:{resourceSpans:[{scopeSpans:[{spans:[{
traceId:incompleteId,spanId:'declare',name:'chat',attributes:[
{key:'input',value:{stringValue:evidenceTask}},
{key:'gen_ai.operation.name',value:{stringValue:'chat'}},
{key:'gen_ai.output.messages',value:{stringValue:JSON.stringify(callOutput)}}
]
}]}]}]}});
assertOtlpSuccess(r);
const currentRuns=(await req('/api/workspace?action=runs&projectId='+projectId,{cookie:owner})).data.runs;
const observed=currentRuns.find(x=>x.traceId===observedId),incomplete=currentRuns.find(x=>x.traceId===incompleteId);
assert.equal(observed.errorCount,1);assert.equal(observed.toolCount,1);assert.equal(observed.dneCount,0);assert.equal(incomplete.dneCount,0);
r=await req('/api/workspace?action=run&id='+observed.id,{cookie:owner});
assert.equal(r.data.analysis.calls[0].verdict,'paired');
assert.deepEqual(r.data.analysis.calls[0].failedExecutionSpanIds,['attempt']);
r=await req('/api/workspace?action=diff&a='+observed.id+'&b='+incomplete.id,{cookie:owner});
assert.equal(r.status,200);
assert.ok(r.data.differences.some(x=>x.type==='incomplete evidence'));
assert.ok(!r.data.differences.some(x=>['deleted','inserted','dne added'].includes(x.type)));
r=await req('/api/workspace',{method:'POST',cookie:owner,body:{action:'finalize',projectId,id:incomplete.id}});
assert.equal(r.status,200);
r=await req('/api/workspace?action=diff&a='+observed.id+'&b='+incomplete.id,{cookie:owner});
assert.equal(r.status,200);
assert.ok(r.data.differences.some(x=>x.type==='dne added'));
evidence.push({journey:'failed observed attempt and pending comparison gate',status:r.status,response:{observedToolCount:observed.toolCount,observedErrorCount:observed.errorCount,finalizedTypes:r.data.differences.map(x=>x.type)}});
mkdirSync('context',{recursive:true});writeFileSync('context/http-evidence.json',JSON.stringify(evidence,null,2)+'\n');console.log(`PASS ${evidence.length} HTTP journeys; sanitized evidence: context/http-evidence.json`);
