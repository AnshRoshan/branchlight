import 'server-only';
import { randomBytes, createHmac, createHash, scryptSync, timingSafeEqual } from 'node:crypto';
import { cookies, headers } from 'next/headers';
import { db } from '@/db';
import { projects, runs, spans, audit } from '@/db/schema';
import { and,eq,desc } from 'drizzle-orm';
const globalSecret=globalThis as typeof globalThis & {__branchlightSecret?:string};
const secret=process.env.SESSION_SECRET??(globalSecret.__branchlightSecret??=randomBytes(32).toString('hex'));
export const uid=()=>crypto.randomUUID();
export const keyHash=(s:string)=>createHash('sha256').update(s).digest('hex');
const sessionMac=(s:string)=>createHmac('sha256',secret).update(s).digest('hex');
export function passwordHash(pass:string,salt=randomBytes(16).toString('hex')){return salt+':'+scryptSync(pass,salt,64).toString('hex')}
export function passwordValid(pass:string,stored:string){const [salt]=stored.split(':');if(!salt)return false;const a=Buffer.from(passwordHash(pass,salt));const b=Buffer.from(stored);return a.length===b.length&&timingSafeEqual(a,b)}
export function sign(id:string){const expiry=Date.now()+7*86400000;const data=`${id}.${expiry}`;return `${data}.${sessionMac(data)}`}
export async function session(){const token=(await cookies()).get('bl_session')?.value;if(!token)return null;const parts=token.split('.');if(parts.length!==3||Number(parts[1])<Date.now())return null;const data=`${parts[0]}.${parts[1]}`;const a=Buffer.from(sessionMac(data));const b=Buffer.from(parts[2]);return a.length===b.length&&timingSafeEqual(a,b)?parts[0]:null}
export async function setSession(id:string){(await cookies()).set('bl_session',sign(id),{httpOnly:true,secure:process.env.NODE_ENV==='production',sameSite:'lax',path:'/',maxAge:7*86400})}
export async function sameOrigin(request:Request){const origin=request.headers.get('origin');if(!origin)return true;return new URL(origin).host===(await headers()).get('host')}
export const fail=(code:string,message:string,status:number)=>Response.json({error:{code,message}},{status});
export async function ownedProject(owner:string,id:string){return (await db.select().from(projects).where(and(eq(projects.id,id),eq(projects.ownerId,owner))).limit(1))[0]}
export async function ownedRun(owner:string,id:string){return (await db.select({run:runs,project:projects}).from(runs).innerJoin(projects,eq(runs.projectId,projects.id)).where(and(eq(runs.id,id),eq(projects.ownerId,owner))).limit(1))[0]}
export async function runSpans(id:string){return db.select().from(spans).where(eq(spans.runId,id)).orderBy(spans.startTime)}
export async function log(projectId:string,action:string,detail:string){await db.insert(audit).values({id:uid(),projectId,action,detail})}
export async function recentAudit(projectId:string){return db.select().from(audit).where(eq(audit.projectId,projectId)).orderBy(desc(audit.createdAt)).limit(30)}
export async function boundedJson(request:Request){const length=Number(request.headers.get('content-length')??0);if(length>1048576)throw new Error('Request exceeds 1 MB');const text=await request.text();if(Buffer.byteLength(text)>1048576)throw new Error('Request exceeds 1 MB');try{return JSON.parse(text) as unknown}catch{throw new Error('Invalid JSON body')}}
