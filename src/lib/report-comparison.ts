// The shape is the diagnostic.v1 wire format, not a full run export.
export const MAX_REPORT_BYTES = 1024 * 1024;
export const INVALID_REPORT = "Choose a valid Branchlight diagnostic v1 report (up to 500 spans).";
const groups = {
  category: ["decision", "tool", "handoff", "retry", "other", "unknown"],
  outcome: ["ok", "error", "unknown"],
  parent: ["root", "recorded", "not-recorded", "ambiguous", "unknown"],
  durationBucket: ["<1ms", "1–<10ms", "10–<100ms", "100–<1000ms", "1–<10s", "10s+", "unknown"],
} as const;
export type Group = keyof typeof groups;
const groupKeys = Object.keys(groups) as Group[];
const states = ["pending", "finalized", "unknown"] as const;
type State = typeof states[number];
export type Summary = { state: State; total: number; counts: Record<Group, number[]> };
const exact = (v: unknown, keys: readonly string[]): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v) &&
  Object.keys(v).length === keys.length && keys.every(k => Object.hasOwn(v, k));
const fail = (): never => { throw new Error(INVALID_REPORT); };
const member = <T extends string>(v: unknown, options: readonly T[]): v is T =>
  typeof v === "string" && (options as readonly string[]).includes(v);

export function summarizeReport(v: unknown): Summary {
  if (!exact(v, ["schema", "runState", "spanCount", "spans"]) ||
      v.schema !== "branchlight.diagnostic.v1" || !member(v.runState, states) ||
      !Array.isArray(v.spans) || v.spans.length > 500 || v.spanCount !== v.spans.length) return fail();
  const total = v.spans.length;
  const ordinal = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n) && n >= 1 && n <= total;
  const counts = Object.fromEntries(groupKeys.map(k => [k, groups[k].map(() => 0)])) as Record<Group, number[]>;
  const seen = new Set<number>();
  for (const row of v.spans) {
    if (!exact(row, ["ref", "parent", "parentRef", "category", "outcome", "durationBucket"]) ||
        !ordinal(row.ref) || seen.has(row.ref) ||
        (row.parent === "recorded" ? !ordinal(row.parentRef) : row.parentRef !== null)) return fail();
    seen.add(row.ref);
    for (const k of groupKeys) {
      const value = row[k];
      const labels: readonly string[] = groups[k];
      if (!member(value, labels)) return fail();
      counts[k][labels.indexOf(value)]++;
    }
  }
  // All references are discarded. Neither ordering nor an ordinal is an identity across files.
  return {state: v.runState, total, counts};
}
export function parseReportText(text: string): Summary {
  if (text.length > MAX_REPORT_BYTES || new TextEncoder().encode(text).length > MAX_REPORT_BYTES) return fail();
  let data: unknown;
  try { data = JSON.parse(text); } catch { return fail(); }
  return summarizeReport(data);
}
export function compareReports(before: Summary, after: Summary) {
  return {
    totals: {before: before.total, after: after.total, delta: after.total - before.total},
    states: {before: before.state, after: after.state},
    groups: groupKeys.map(key => ({key, rows: groups[key].map((label, i) => ({
      label, before: before.counts[key][i], after: after.counts[key][i], delta: after.counts[key][i] - before.counts[key][i],
    }))})),
  };
}
