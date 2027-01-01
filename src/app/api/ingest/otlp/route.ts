import { ingest } from '@/lib/ingest';

export async function POST(request: Request) {
  const response = await ingest(request, 'otlp');
  if (!response.ok) return response;
  // All accepted batches commit atomically. The OTLP/HTTP JSON full-success
  // ExportTraceServiceResponse omits partialSuccess, even for a new trace.
  return Response.json({}, { status: 200 });
}
