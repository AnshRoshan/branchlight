// v1 is an allowlist projection. Never spread an export record into the report.
export const MAX_EXPORT_BYTES = 32 * 1024 * 1024;
export const INVALID_EXPORT = "Choose a Branchlight run export with at most 500 recorded spans.";
const record = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const categories = ["decision", "tool", "handoff", "retry", "other"] as const;
type Category = typeof categories[number] | "unknown";
function category(kind: unknown): Category {
  return categories.find(c => kind === c) ?? "unknown";
}
function status(value: unknown): "ok" | "error" | "unknown" {
  return value === "ok" || value === "error" ? value : "unknown";
}
// Only interpret matching, unambiguous timestamp formats. No absolute times leave here.
function duration(start: unknown, end: unknown) {
  if (typeof start !== "string" || typeof end !== "string") return "unknown";
  let ms: number;
  if (/^[1-9]\d{17,18}$/.test(start) && /^[1-9]\d{17,18}$/.test(end)) {
    ms = Number(BigInt(end) - BigInt(start)) / 1e6;
  } else {
    const iso = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/;
    if (!iso.test(start) || !iso.test(end)) return "unknown";
    const ts = (s: string) => {
      const n = Date.parse(s);
      return Number.isFinite(n) && new Date(n).toISOString() === (s.includes(".") ? s : s.slice(0, -1) + ".000Z") ? n : NaN;
    };
    ms = ts(end) - ts(start);
  }
  if (!Number.isFinite(ms) || ms < 0) return "unknown";
  return ms < 1 ? "<1ms" : ms < 10 ? "1–<10ms" : ms < 100 ? "10–<100ms"
    : ms < 1000 ? "100–<1000ms" : ms < 10000 ? "1–<10s" : "10s+";
}
export function diagnosticReport(input: unknown) {
  if (!record(input) || !record(input.run) || !Array.isArray(input.spans)
      || input.spans.length > 500 || !input.spans.every(record)) throw new Error(INVALID_EXPORT);
  const rows: Record<string, unknown>[] = input.spans;
  const refs = new Map<string, number | null>();
  for (const [i, row] of rows.entries()) {
    if (typeof row.spanId === "string" && row.spanId.length)
      refs.set(row.spanId, refs.has(row.spanId) ? null : i + 1);
  }
  const spans = rows.map((s, i) => {
    const id = s.parentSpanId;
    const ref = typeof id === "string" ? refs.get(id) : undefined;
    const parent = id === null ? "root" : typeof id !== "string" || !id ? "unknown"
      : ref === undefined ? "not-recorded" : ref === null ? "ambiguous" : "recorded";
    return {ref: i + 1, parent, parentRef: parent === "recorded" ? ref! : null,
      category: category(s.kind), outcome: status(s.status), durationBucket: duration(s.startTime, s.endTime)};
  });
  const runState = input.run.status === "pending" || input.run.status === "finalized" ? input.run.status : "unknown";
  return {schema: "branchlight.diagnostic.v1", runState, spanCount: spans.length, spans};
}
export function parseExport(text: string): unknown {
  try { return JSON.parse(text); } catch { throw new Error(INVALID_EXPORT); }
}
