import { validateRawStepIdentity } from './raw-step-identity.ts';

export const MAX_BYTES = 1_048_576;
const MAX_SPANS = 200;
type Format = 'Raw run' | 'OTLP JSON' | 'Unknown';
export type PreflightResult =
  | { ok: false; format: Format; issue: string }
  | { ok: true; format: 'Raw run'; steps: number }
  | { ok: true; format: 'OTLP JSON'; resources: number; scopes: number; spans: number; traces: number; repeats: number };

const reject = (format: Format, issue: string): PreflightResult => ({ ok: false, format, issue });
const record = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v);
export const oversized = () => reject('Unknown', 'File exceeds the 1 MiB request limit. Choose a smaller file.');

/** Pure, value-free local shape check. No project, storage, payload rendering or server calls. */
export function preflight(text: string): PreflightResult {
  if (text.length > MAX_BYTES || new TextEncoder().encode(text).byteLength > MAX_BYTES) return oversized();
  let data: unknown;
  try { data = JSON.parse(text); }
  catch { return reject('Unknown', 'Not valid JSON. Choose a JSON file, not protobuf or JSON Lines.'); }
  if (!record(data)) return reject('Unknown', 'Expected one JSON object with steps or resourceSpans.');
  if ('steps' in data && 'resourceSpans' in data) return reject('Unknown', 'Mixed envelope: use either steps or resourceSpans in one file.');
  if ('steps' in data) {
    const steps = data.steps;
    if (!Array.isArray(steps) || !steps.length) return reject('Raw run', 'steps must be a nonempty array.');
    if (steps.length > MAX_SPANS) return reject('Raw run', 'More than 200 steps in one file.');
    // Match normalizeRaw's id → spanId → generated step-N order for scalar IDs.
    // Deliberately avoid attempting to stringify nested objects in this local preview.
    const ids: string[] = [];
    for (const [i, step] of steps.entries()) {
      const id = record(step) ? step.id ?? step.spanId : null;
      if (id != null && typeof id === 'object') return reject('Raw run', `steps[${i}] has a nested ID. This preview supports only scalar or omitted IDs.`);
      ids.push(id == null || id === '' ? `step-${i + 1}` : String(id));
    }
    const issue = validateRawStepIdentity(steps, i => ids[i]);
    return issue ? reject('Raw run', issue) : { ok: true, format: 'Raw run', steps: steps.length };
  }
  if (!('resourceSpans' in data)) return reject('Unknown', 'Unknown envelope. Expected steps or resourceSpans; a saved Branchlight export is not an ingest file.');
  const groups = data.resourceSpans;
  if (!Array.isArray(groups) || !groups.length) return reject('OTLP JSON', 'resourceSpans must be a nonempty array.');
  let scopes = 0, spans = 0, repeats = 0;
  const traces = new Map<string, Set<string>>();
  for (const [r, group] of groups.entries()) {
    const scopeList = record(group) ? group.scopeSpans ?? group.instrumentationLibrarySpans : null;
    if (!Array.isArray(scopeList)) return reject('OTLP JSON', `Resource group ${r + 1} needs a scopeSpans array (or instrumentationLibrarySpans).`);
    scopes += scopeList.length;
    for (const [s, scope] of scopeList.entries()) {
      const list = record(scope) ? scope.spans : null;
      if (!Array.isArray(list)) return reject('OTLP JSON', `Resource ${r + 1}, scope ${s + 1}: expected a spans array.`);
      for (const span of list) {
        if (++spans > MAX_SPANS) return reject('OTLP JSON', 'More than 200 span entries in this request, including repeats.');
        const trace = record(span) ? span.traceId ?? span.trace_id : null;
        const id = record(span) ? span.spanId ?? span.span_id : null;
        if (typeof trace !== 'string' || !trace || typeof id !== 'string' || !id)
          return reject('OTLP JSON', `Span entry ${spans}: the preview expects nonempty string trace and span IDs.`);
        const ids = traces.get(trace) ?? new Set<string>();
        if (ids.has(id)) repeats++;
        ids.add(id);
        traces.set(trace, ids);
      }
    }
  }
  if (!spans) return reject('OTLP JSON', 'No span entries found. Check the resource and scope arrays.');
  return { ok: true, format: 'OTLP JSON', resources: groups.length, scopes, spans, traces: traces.size, repeats };
}
