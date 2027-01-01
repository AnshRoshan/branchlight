import { db } from '@/db';
import { projects,runs,spans } from '@/db/schema';
import { eq,and,sql } from 'drizzle-orm';
import { normalizeOtlp,taskHash,SpanInput } from '@/lib/core';
import { normalizeRawUpload } from '@/lib/raw-step-validation';
import { boundedJson,fail,keyHash,ownedProject,sameOrigin,session,uid } from '@/lib/server';
const hits=new Map<string,{count:number;until:number}>();
export async function ingest(request:Request,mode:'raw'|'otlp'){
 try{
  const bearer=request.headers.get('authorization')?.replace(/^Bearer /i,'').trim();let project;
  if(bearer)project=(await db.select().from(projects).where(eq(projects.keyHash,keyHash(bearer))).limit(1))[0];
  else if(mode==='raw'){if(!await sameOrigin(request))return fail('origin','Cross-origin request rejected.',403);const owner=await session();const projectId=new URL(request.url).searchParams.get('projectId');if(owner&&projectId)project=await ownedProject(owner,projectId)}
  if(!project)return fail('unauthorized','Use a valid project ingest key (Bearer) or sign in for raw upload.',401);
  const rate=hits.get(project.id);if(rate&&rate.until>Date.now()&&rate.count>=60)return fail('rate_limited','Maximum 60 ingest requests per minute per project.',429);hits.set(project.id,{count:rate&&rate.until>Date.now()?rate.count+1:1,until:Date.now()+60000});
  let input:unknown;try{input=await boundedJson(request)}catch(e){return fail('invalid_payload',e instanceof Error?e.message:'Invalid JSON',String(e).includes('1 MB')?413:400)}
  let parsed:SpanInput[];try{parsed=mode==='otlp'?normalizeOtlp(input):normalizeRawUpload(input)}catch(e){return fail('invalid_payload',e instanceof Error?e.message:'Invalid trace',400)}
  // A valid empty export is still an authenticated, size- and rate-limited request,
  // but it has no run to create, finalize or charge against the monthly allowance.
  if(mode==='otlp'&&!parsed.length)return Response.json({});
  if(parsed.length>200)return fail('too_many_spans','Maximum 200 spans per request. Reduce exporter batch size.',413);
  const grouped=new Map<string,SpanInput[]>();const fallbackTrace=String((input as Record<string,unknown>).traceId??uid());for(const s of parsed){const trace=s.traceId??fallbackTrace;if(!grouped.has(trace))grouped.set(trace,[]);grouped.get(trace)!.push(s)}
  const first=mode==='raw'?String((input as Record<string,unknown>).input??''):'';
  try{
   const result=await db.transaction(async tx=>{
    await tx.select({id:projects.id}).from(projects).where(eq(projects.id,project.id)).for('update');
    const current=await tx.select({count:sql<number>`count(*)::int`}).from(runs).where(and(eq(runs.projectId,project.id),sql`${runs.createdAt} >= date_trunc('month', now())`));
    const existing=await tx.select({id:runs.id,traceId:runs.traceId,status:runs.status}).from(runs).where(eq(runs.projectId,project.id));const known=new Map(existing.map(r=>[r.traceId,r]));
    const newRuns=[...grouped.keys()].filter(x=>!known.has(x));if(Number(current[0]?.count??0)+newRuns.length>500)throw new Error('plan_limit');
    let created=0,appended=0,duplicates=0;
    for(const [trace,items] of grouped){const old=known.get(trace);if(old&&mode==='raw'){duplicates++;continue}if(old&&old.status==='finalized')throw new Error('finalized');
     const id=old?.id??uid();if(!old){const task=first||String(items[0].attributes['gen_ai.input.messages']??items[0].attributes['input']??items[0].name);await tx.insert(runs).values({id,projectId:project.id,traceId:trace,taskHash:taskHash(task),taskDigest:task.slice(0,80),status:mode==='raw'?'finalized':'pending',framework:mode==='raw'?'raw':String(items[0].attributes['service.name']??'otel').slice(0,80)});created++}
     const existingSpanIds=new Set(old?(await tx.select({spanId:spans.spanId}).from(spans).where(eq(spans.runId,id))).map(s=>s.spanId):[]);
     const unique=items.filter((s,i)=>!existingSpanIds.has(s.spanId)&&items.findIndex(x=>x.spanId===s.spanId)===i);
     if(existingSpanIds.size+unique.length>500)throw new Error('span_limit');
     if(unique.length)await tx.insert(spans).values(unique.map(s=>({id:uid(),runId:id,spanId:s.spanId,parentSpanId:s.parentSpanId??null,name:s.name.slice(0,200),operation:s.operation.slice(0,100),kind:s.kind,toolName:s.toolName??null,callId:s.callId??null,model:s.model??null,startTime:s.startTime??null,endTime:s.endTime??null,status:s.status??'ok',attributes:s.attributes,output:s.output??null})));
     if(old){if(unique.length)appended+=unique.length;else duplicates++}
    }
    return {created,appended,duplicates};
   });return Response.json({ok:true,...result,status:mode==='raw'?'finalized':'pending',note:mode==='otlp'?'Finalize after all batches arrive; missing execution remains unresolved until then.':undefined},{status:result.created?201:200});
  }catch(e){if(e instanceof Error&&e.message==='plan_limit')return fail('plan_limit','500 new runs per project per month. Ingest was not stored.',402);if(e instanceof Error&&e.message==='span_limit')return fail('span_limit','Maximum 500 spans per run. Ingest was not stored.',413);if(e instanceof Error&&e.message==='finalized')return fail('finalized','This trace is finalized. New spans were not stored.',409);if(e instanceof Error&&e.message.includes('duplicate key'))return fail('duplicate','Duplicate span or trace ID. Nothing was stored.',409);throw e}
 }catch(e){console.error('ingest failed',e instanceof Error?e.message:'unknown');return fail('server_error','Ingest failed. Retry after checking the database connection.',500)}
}
