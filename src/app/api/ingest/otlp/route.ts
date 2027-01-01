import { ingest } from '@/lib/ingest';
export async function POST(request:Request){return ingest(request,'otlp')}
