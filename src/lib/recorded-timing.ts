// Projection retains no input objects, free text, source IDs or absolute timestamps.
export const TIMING_FILE_LIMIT = 32 * 1024 * 1024;
const U64_MAX = BigInt("18446744073709551615");
const ZERO = BigInt(0);
const MILLION = BigInt(1_000_000);
const BILLION = BigInt(1_000_000_000);
const isRecord = (x: unknown): x is Record<string, unknown> =>
  typeof x === "object" && x !== null && !Array.isArray(x);

type Stamp = { ns: bigint } | { fault: "missing" | "unsupported" };
function readStamp(value: unknown, allowShortDecimals: boolean): Stamp {
  if (value == null || value === "") return { fault: "missing" };
  if (typeof value !== "string") return { fault: "unsupported" };
  // OTLP JSON convention is uint64 nanoseconds as text. Short bare values may
  // instead be raw seconds, milliseconds, ticks or offsets: opt in explicitly.
  if (/^(?:0|[1-9]\d{0,19})$/.test(value) && (value.length >= 18 || allowShortDecimals)) {
    const ns = BigInt(value);
    if (ns <= U64_MAX) return { ns };
  }
  const iso = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(?:\.(\d{1,9}))?Z$/.exec(value);
  if (iso) {
    const ms = Date.parse(iso[1] + ".000Z");
    if (Number.isFinite(ms) && new Date(ms).toISOString() === iso[1] + ".000Z") {
      return { ns: BigInt(ms) * MILLION + BigInt((iso[2] ?? "").padEnd(9, "0")) };
    }
  }
  return { fault: "unsupported" };
}
type TimingRow = {
  ref: number;
  category: string;
  issue: string | null;
  offsetNs: string | null;
  endNs: string | null;
  durationNs: string | null;
  leftPct: number;
  widthPct: number;
};
export type TimingView = { extentNs: string | null; plotted: number; rows: TimingRow[] };
const pct = (n: bigint, extent: bigint) => extent === ZERO ? 0 : Number(n * MILLION / extent) / 10_000;
const kinds = new Set(["decision", "tool", "handoff", "retry", "other", "error"]);

export function recordedTiming(input: unknown, allowShortDecimals = false): TimingView {
  if (!isRecord(input) || !isRecord(input.run) || !Array.isArray(input.spans) ||
      input.spans.length > 500 || !input.spans.every(isRecord)) {
    throw new Error("Expected a full Branchlight run export with up to 500 recorded spans.");
  }
  let first: bigint | null = null, last: bigint | null = null, plotted = 0;
  const bounds = input.spans.map((row, i) => {
    const s = readStamp(row.startTime, allowShortDecimals), e = readStamp(row.endTime, allowShortDecimals);
    const category = typeof row.kind === "string" && kinds.has(row.kind) ? row.kind : "unknown";
    const details = { ref: i + 1, category };
    if ("fault" in s || "fault" in e) {
      return { ...details, issue: ["fault" in s && (s.fault + " start"), "fault" in e && (e.fault + " end")].filter(Boolean).join("; ") };
    }
    if (e.ns < s.ns) return { ...details, issue: "end before start" };
    first = first === null || s.ns < first ? s.ns : first;
    last = last === null || e.ns > last ? e.ns : last;
    plotted++;
    return { ...details, start: s.ns, end: e.ns };
  });
  const origin: bigint = first ?? ZERO;
  const extent: bigint = last === null ? ZERO : last - origin;
  // Keep export ordinals stable even when the recorded intervals are out of order.
  const rows: TimingRow[] = bounds.map(b => {
    const blank = { ref: b.ref, category: b.category, offsetNs: null, endNs: null, durationNs: null, leftPct: 0, widthPct: 0 };
    if ("issue" in b) return { ...blank, issue: b.issue };
    const a = b.start - origin, e = b.end - origin, duration = b.end - b.start;
    return { ref: b.ref, category: b.category, issue: null, offsetNs: a.toString(), endNs: e.toString(), durationNs: duration.toString(), leftPct: pct(a, extent), widthPct: pct(duration, extent) };
  });
  return { extentNs: plotted ? extent.toString() : null, plotted, rows };
}
// Use a compact exact unit only when it does not hide any fractional part.
export function displayNs(v: string | null): string {
  if (v === null) return "—";
  const n = BigInt(v);
  if (n === ZERO) return "0 ns";
  for (const [scale, unit] of [[BILLION, "s"], [MILLION, "ms"], [BigInt(1000), "µs"]] as const) {
    if (n % scale === ZERO) return (n / scale).toString() + " " + unit;
  }
  return n.toString() + " ns";
}
