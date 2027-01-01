# Inspect recorded timing

On a running Branchlight instance, open `/timing`. Try the fictional example, or choose a full JSON file previously exported with **Export JSON** from the run inspector. Selecting a file reads it into this browser tab only; it does not ingest the file, send its contents to a server, or store the results. **Clear** forgets the current view. The page accepts at most 32 MiB / 500 recorded spans.

- The table keeps export order. Each row is identified by ordinal and recorded category, without displaying source names, IDs or payloads.
- Start and end are **offsets** from the earliest usable start. The duration of an interval is end minus start. The observed extent runs from the earliest usable start to the latest usable end. Overlap is not summed. A 0 ns interval is a point, not missing data.
- Supported input: canonical UTC ISO strings ending in Z (0–9 fractional digits) or canonical unsigned decimal Unix-nanosecond strings (18–20 digits, within uint64 range). Enable the short-decimal option **before selecting a file** only when you know that shorter digit strings represent Unix nanoseconds, not raw milliseconds or seconds. Numeric JSON timestamps, unsupported formats, missing endpoints, and reversed intervals are not plotted.
- Exact subtraction precedes chart scaling. The text table reports exact intervals; thin bars have a minimum visible width. It does not estimate clock skew, request latency, cost, cumulative work, causality, execution or a critical path.
- The page accepts full run exports only, not an OTLP envelope, raw upload or metadata-only report. See the synthetic checks in `tests/recorded-timing.test.ts`.
