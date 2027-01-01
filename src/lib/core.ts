import { createHash } from 'node:crypto';
export type SpanInput={spanId:string;parentSpanId?:string|null;name:string;operation:string;kind:string;toolName?:string|null;callId?:string|null;model?:string|null;startTime?:string|null;endTime?:string|null;status?:string;attributes:Record<string,unknown>;output?:unknown;traceId?:string};
type Obj=Record<string,unknown>;
const obj=(v:unknown):Obj=>v && typeof v==='object' && !Array.isArray(v)?v as Obj:{};
const arr=(v:unknown):unknown[]=>Array.isArray(v)?v:[];
const str=(v:unknown):string=>typeof v==='string'?v: v==null?'':String(v);
const parse=(v:unknown):unknown=>{if(typeof v!=='string')return v;try{return JSON.parse(v)}catch{return v}};
const value=(v:unknown):unknown=>{const o=obj(v);return o.stringValue??o.intValue??o.doubleValue??o.boolValue??(o.arrayValue?arr(obj(o.arrayValue).values).map(value):undefined)??v};
const attrs=(v:unknown):Obj=>Object.fromEntries(arr(v).map(x=>[str(obj(x).key),value(obj(x).value)]).filter(x=>x[0]));
export const hash=(v:string)=>createHash('sha256').update(v).digest('hex');
export const taskHash=(v:string)=>hash(v.toLowerCase().replace(/\d+/g,'').replace(/\s+/g,' ').trim());
/** OTLP repeated fields may be omitted when empty, but a malformed wrapper is not an empty export. */
function otlpObject(value:unknown,label:string):Obj{
 if(!value||typeof value!=='object'||Array.isArray(value))throw new Error(label+' must be an object');
 return value as Obj;
}
function otlpChildren(parent:Obj,field:string,label:string,metadata:string[]=[]):unknown[]{
 const children=parent[field];
 if(children===undefined){
  // Do not silently acknowledge a raw upload, saved report, or misplaced span list.
  if(Object.keys(parent).some(key=>!metadata.includes(key)))throw new Error(label+' is missing '+field+'[]');
  return [];
 }
 if(!Array.isArray(children))throw new Error(label+'.'+field+' must be an array');
 return children;
}
export function normalizeOtlp(input:unknown):SpanInput[]{
 const envelope=otlpObject(input,'OTLP trace request');
 if('steps' in envelope)throw new Error('Raw steps belong on the raw ingest endpoint');
 const resources=otlpChildren(envelope,'resourceSpans','OTLP trace request');
 const rows:SpanInput[]=[];
 for(const [ri,r] of resources.entries()){
  const path='resourceSpans['+ri+']', resource=otlpObject(r,path);
  if('scopeSpans' in resource&&'instrumentationLibrarySpans' in resource)throw new Error(path+' must use only one scope list');
  const field='instrumentationLibrarySpans' in resource?'instrumentationLibrarySpans':'scopeSpans';
  const scopes=otlpChildren(resource,field,path,['resource','schemaUrl']);
  const ra=attrs(resource.resource===undefined?undefined:otlpObject(resource.resource,path+'.resource').attributes);
  for(const [si,scope] of scopes.entries()){
   const scopePath=path+'.'+field+'['+si+']', group=otlpObject(scope,scopePath);
   if(group.scope!==undefined)otlpObject(group.scope,scopePath+'.scope');
   if(group.instrumentationLibrary!==undefined)otlpObject(group.instrumentationLibrary,scopePath+'.instrumentationLibrary');
   const items=otlpChildren(group,'spans',scopePath,['scope','instrumentationLibrary','schemaUrl']);
   for(const item of items){
 const s=obj(item), a={...ra,...attrs(s.attributes)}; const op=str(a['gen_ai.operation.name']??a['gen_ai.operation']??s.name).split(' ')[0];
 const toolName=str(a['gen_ai.tool.name']??a['tool.name']??(op==='execute_tool'?str(s.name).replace(/^execute_tool\s*/,''):''));
 const output=parse(a['gen_ai.output.messages']??a['gen_ai.completion']??a['output']??a['gen_ai.tool.calls']);
 rows.push({traceId:str(s.traceId??s.trace_id),spanId:str(s.spanId??s.span_id),parentSpanId:str(s.parentSpanId??s.parent_span_id)||null,name:str(s.name)||op,operation:op,kind:kind(op,str(obj(s.status).code)),toolName:toolName||null,callId:str(a['gen_ai.tool.call.id']??a['tool_call_id'])||null,model:str(a['gen_ai.request.model']??a['gen_ai.response.model'])||null,startTime:str(s.startTimeUnixNano??s.start_time_unix_nano),endTime:str(s.endTimeUnixNano??s.end_time_unix_nano),status:isErrorStatus(obj(s.status).code)?'error':'ok',attributes:a,output});
 }}}
 if(rows.some(x=>!x.traceId||!x.spanId))throw new Error('Every span needs traceId and spanId');
 return rows;
}
/** Error outcome and execution category are independent. */
export function isErrorStatus(status:unknown):boolean{
 return /^(2|error|status_code_error)$/i.test(str(status));
}
function isToolOperation(operation:string):boolean{
 return operation==='execute_tool'||operation==='tool';
}
export function kind(op:string,status:string){
 if(isToolOperation(op))return 'tool';
 if(isErrorStatus(status))return 'error';
 if(['chat','generate','generate_content','text_completion','completion'].includes(op))return 'decision';
 if(op.includes('handoff'))return 'handoff';
 if(op.includes('retry'))return 'retry';
 return 'other';
}
/** Existing rows may have been categorized as error when the operation was a tool. */
export function observedKind(span:SpanInput):string{
 return isToolOperation(span.operation)||span.kind==='tool'?'tool':span.kind;
}
export function observedError(span:SpanInput):boolean{
 return span.kind==='error'||isErrorStatus(span.status);
}
export function normalizeRaw(input:unknown):SpanInput[]{const o=obj(input);const steps=arr(o.steps);if(!steps.length)throw new Error('steps[] is required');if(steps.length>200)throw new Error('Maximum 200 steps per upload');return steps.map((x,i)=>{const s=obj(x);const operation=str(s.operation??s.kind??'other');return {traceId:str(o.traceId)||undefined,spanId:str(s.id??s.spanId)||`step-${i+1}`,parentSpanId:str(s.parentId??s.parentSpanId)||null,name:str(s.name)||operation,operation,kind:kind(operation,str(s.status)),toolName:str(s.toolName)||null,callId:str(s.callId)||null,model:str(s.model)||null,startTime:str(s.startTime)||null,endTime:str(s.endTime)||null,status:isErrorStatus(s.status)?'error':str(s.status)||'ok',attributes:obj(s.attributes),output:s.output??null}})}
function declarations(output:unknown):{id:string;toolName:string;args:unknown;raw:unknown}[]{const found:{id:string;toolName:string;args:unknown;raw:unknown}[]=[];function walk(v:unknown,depth:number){if(depth>5)return;const p=parse(v);if(Array.isArray(p)){p.forEach(x=>walk(x,depth+1));return}const o=obj(p);const calls=arr(o.tool_calls??o.toolCalls??o.function_calls);for(const c of calls){const t=obj(c), f=obj(t.function);const name=str(f.name??t.name);if(name)found.push({id:str(t.id??t.call_id),toolName:name,args:parse(f.arguments??t.arguments??t.args),raw:c})}for(const key of ['message','messages','choices','output','content'])if(o[key])walk(o[key],depth+1)}walk(output,0);return found}
export type CallVerdict='paired'|'paired_by_name'|'ambiguous'|'unresolved'|'suppressed'|'declared_not_executed';
export type CallEvidence={
 spanId:string;toolName:string;callId:string;verdict:CallVerdict;raw:unknown;
 executionSpanIds:string[];failedExecutionSpanIds:string[];explanation:string;
};
const executionKey=(span:SpanInput)=>JSON.stringify([span.traceId??'',span.spanId]);
function sameTrace(decl:SpanInput,exec:SpanInput):boolean{
 return !decl.traceId||!exec.traceId||decl.traceId===exec.traceId;
}
/** Reject contradictory comparable timestamps, not missing/invalid optional ones. */
function compatibleTime(decl:SpanInput,exec:SpanInput):boolean{
 const end=decl.endTime,start=exec.startTime;
 if(!end||!start)return true;
 if(/^\d+$/.test(end)&&/^\d+$/.test(start))return BigInt(start)>=BigInt(end);
 // Raw senders may use ISO timestamps rather than OTLP nanoseconds.
 if(/^\d{4}-\d{2}-\d{2}T/.test(end)&&/^\d{4}-\d{2}-\d{2}T/.test(start)){
  const a=Date.parse(end),b=Date.parse(start);
  if(Number.isFinite(a)&&Number.isFinite(b))return b>=a;
 }
 return true;
}
export function analyze(rows:SpanInput[],finalized:boolean,allowlist:string[]=[]){
 const executions=[...new Map(rows.filter(x=>observedKind(x)==='tool'&&x.toolName).map(x=>[executionKey(x),x])).values()];
 const declared=rows.flatMap(row=>declarations(row.output??row.attributes['gen_ai.output.messages']).map(d=>({row,d})));

 const possible=(row:SpanInput,d:{id:string;toolName:string})=>executions.filter(e=>
  executionKey(e)!==executionKey(row)&&sameTrace(row,e)&&e.toolName===d.toolName&&
  (!d.id||!e.callId||d.id===e.callId)
 );
 // Count demand in one pass. Do not retain a declaration-by-execution matrix
 // or repeatedly rescan all declarations for each candidate span.
 const exactDemand=new Map<string,number>();
 const compatibleDemand=new Map<string,number>();
 const increment=(map:Map<string,number>,key:string)=>map.set(key,(map.get(key)??0)+1);
 for(const {row,d} of declared){
  for(const e of possible(row,d)){
   if(!compatibleTime(row,e))continue;
   const key=executionKey(e);
   increment(compatibleDemand,key);
   if(d.id&&e.callId===d.id)increment(exactDemand,key);
  }
 }
 const calls:CallEvidence[]=declared.map(({row,d})=>{
  const finish=(verdict:CallVerdict,explanation:string,matched:SpanInput[]=[]):CallEvidence=>({
   spanId:row.spanId,toolName:d.toolName,callId:d.id,verdict,raw:d.raw,
   executionSpanIds:matched.map(e=>e.spanId),
   failedExecutionSpanIds:matched.filter(observedError).map(e=>e.spanId),
   explanation
  });
  // Matching IDs take precedence over a weak name-only indication. Multiple
  // individually attributable spans may be attempts or retries of the same call.
  const plausible=possible(row,d);
  const compatible=plausible.filter(e=>compatibleTime(row,e));
  const exact=d.id?compatible.filter(e=>e.callId===d.id&&exactDemand.get(executionKey(e))===1):[];
  if(exact.length)return finish('paired','Matching recorded tool and call ID. Failed attempts are evidence of an attempt, not success.',exact);
  // Even if no match is visible yet, additional OTLP batches may arrive.
  if(!finalized)return finish('unresolved','This trace is still open; later batches may contain execution evidence.');

  // A missing ID, competing declaration or contradictory timestamp cannot
  // establish unique identity. Name-only pairing is explicitly a heuristic.
  if(!d.id&&compatible.length===1&&!compatible[0].callId){
   const e=compatible[0];
   if(compatibleDemand.get(executionKey(e))===1){
    return finish('paired_by_name','A single compatible same-name execution without call IDs. Heuristic evidence, not exact identity.',[e]);
   }
  }
  if(plausible.length)return finish('ambiguous','Same-name evidence exists, but incomplete IDs, competing declarations or inconsistent timing prevent a reliable match.');
  if(allowlist.includes(d.toolName))return finish('suppressed','Project suppression applied to an unmatched declaration. This is not execution evidence.');
  return finish('declared_not_executed','No matching execution span was recorded in this finalized trace. This does not prove the tool did not run.');
 });
 return {calls,missing:calls.filter(x=>x.verdict==='declared_not_executed')};
}
export type CompareContext={aFinalized?:boolean;bFinalized?:boolean;allowlist?:string[]};
export function compareRuns(a:SpanInput[],b:SpanInput[],context:CompareContext={}){
 const left=a.slice(0,500),right=b.slice(0,500);
 const truncated=a.length>500||b.length>500;
 const complete=context.aFinalized===true&&context.bFinalized===true&&!truncated;
 const token=(x:SpanInput)=>[observedKind(x),x.toolName??x.operation].join(':');
 const dp=Array.from({length:left.length+1},()=>new Uint16Array(right.length+1));
 for(let i=left.length-1;i>=0;i--)for(let j=right.length-1;j>=0;j--){
  dp[i][j]=token(left[i])===token(right[j])?1+dp[i+1][j+1]:Math.max(dp[i+1][j],dp[i][j+1]);
 }
 const result:{type:string;a?:string;b?:string;detail:string}[]=[];
 if(!complete)result.push({type:'incomplete evidence',detail:'Comparison covers recorded spans only. Both runs must be explicitly finalized and untruncated before missing-execution warnings are compared.'});
 let i=0,j=0;
 while(i<left.length||j<right.length){
  if(i<left.length&&j<right.length&&token(left[i])===token(right[j])){
   const x=left[i],y=right[j];
   const arg=(s:SpanInput)=>JSON.stringify(s.attributes['gen_ai.tool.call.arguments']??s.attributes['tool.args']??null);
   let type='equal';
   const routes=(s:SpanInput)=>declarations(s.output).map(c=>c.toolName).join(',');
   if(routes(x)!==routes(y))type='branch changed';
   else if(x.model!==y.model)type='model changed';
   else if(arg(x)!==arg(y))type='args changed';
   else if(JSON.stringify(x.output)!==JSON.stringify(y.output))type='output changed';
   else if(observedError(x)!==observedError(y)||(!observedError(x)&&!observedError(y)&&x.status!==y.status))type='status changed';
   result.push({type,a:x.spanId,b:y.spanId,detail:[x.name,y.name].join(' → ')});
   i++;j++;
  }else if(j<right.length&&(i===left.length||dp[i][j+1]>=dp[i+1][j])){
   result.push({type:complete?'inserted':'observed only in B',b:right[j].spanId,detail:right[j].name});j++;
  }else{
   result.push({type:complete?'deleted':'observed only in A',a:left[i].spanId,detail:left[i].name});i++;
  }
 }
 if(complete){
  // Respect project suppression in both runs and account for repeated
  // warning occurrences without treating a set as evidence of equal counts.
  const priorMissing=new Map<string,number>();
  const warningKey=(c:CallEvidence)=>JSON.stringify([c.toolName,c.callId]);
  for(const c of analyze(left,true,context.allowlist).missing){
   const key=warningKey(c);priorMissing.set(key,(priorMissing.get(key)??0)+1);
  }
  for(const c of analyze(right,true,context.allowlist).missing){
   const key=warningKey(c),prior=priorMissing.get(key)??0;
   if(prior)priorMissing.set(key,prior-1);
   else result.push({type:'dne added',b:c.spanId,detail:c.toolName+': no matching execution span recorded in finalized B (not proof of non-execution)'});
  }
 }
 if(truncated)result.push({type:'truncated',detail:'Only first 500 spans per run compared'});
 return result;
}
