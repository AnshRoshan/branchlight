"use client";
import { useRef, useState } from "react";
import Link from "next/link";
import { displayNs, recordedTiming, TIMING_FILE_LIMIT, type TimingView } from "@/lib/recorded-timing";
import styles from "./timing.module.css";

const example = { run: {}, spans: [
  { kind: "decision", startTime: "2025-01-01T00:00:00Z", endTime: "2025-01-01T00:00:00.050Z" },
  { kind: "tool", startTime: "2025-01-01T00:00:00.010Z", endTime: "2025-01-01T00:00:00.035Z" },
  { kind: "handoff", startTime: "2025-01-01T00:00:00.050Z", endTime: "2025-01-01T00:00:00.050Z" },
  { kind: "other", startTime: "2025-01-01T00:00:00.025Z", endTime: null },
] };

export default function TimingPage() {
  const [view, setView] = useState<TimingView | null>(null);
  const [notice, setNotice] = useState("No file loaded.");
  const [allowShort, setAllowShort] = useState(false);
  const revision = useRef(0);
  const picker = useRef<HTMLInputElement>(null);
  function reset(message: string) {
    revision.current++; setView(null); setNotice(message);
    if (picker.current) picker.current.value = "";
  }
  async function read(file: File | undefined) {
    const ticket = ++revision.current;
    setView(null);
    if (!file) { setNotice("No file loaded."); return; }
    if (file.size > TIMING_FILE_LIMIT) { setNotice("File too large. Choose an export no larger than 32 MiB."); return; }
    setNotice("Reading this file locally…");
    try {
      const contents = await file.text();
      if (ticket !== revision.current) return;
      let input: unknown;
      try { input = JSON.parse(contents); } catch { setNotice("Not valid JSON. Choose a full Branchlight run export."); return; }
      const next = recordedTiming(input, allowShort);
      setView(next); setNotice("Local file inspected. " + next.plotted + " of " + next.rows.length + " spans have a usable interval.");
    } catch {
      if (ticket === revision.current) setNotice("Could not read this file as a full Branchlight export (up to 500 recorded spans).");
    }
  }

  return <main className={styles.wrap}>
    <Link href="/" prefetch={false}>← Branchlight</Link>
    <header><span className={styles.eyebrow}>LOCAL INSPECTOR / TIMING</span><h1>Recorded span timing</h1>
      <p>See when recorded intervals overlap and where the timestamps are incomplete. Open a full JSON run export from the console. The file stays in this tab; nothing is uploaded or saved.</p></header>
    <section className={styles.panel} aria-labelledby="load"><h2 id="load">Choose an export</h2>
      <p>Up to 32 MiB and 500 spans. A raw upload, OTLP envelope, or metadata-only report is not a full run export.</p>
      <label className={styles.file}>Full run export (.json)<input ref={picker} type="file" accept=".json,application/json" onChange={e => void read(e.currentTarget.files?.[0])}/></label>
      <label className={styles.option}><input type="checkbox" checked={allowShort} onChange={e => { setAllowShort(e.target.checked); reset("Timestamp setting changed. Select the file again."); }}/> Interpret short digit strings as Unix nanoseconds (only for known inputs)</label>
      <div className={styles.actions}><button onClick={() => { reset("Fictional example: 3 of 4 spans have a usable interval."); setView(recordedTiming(example)); }}>Try a fictional example</button>
        {view && <button onClick={() => reset("View cleared.")}>Clear</button>}</div>
      <p role="status" className={styles.notice}>{notice}</p>
    </section>
    {view && <section className={styles.panel} aria-labelledby="summary"><h2 id="summary">Recorded intervals</h2>
      <dl className={styles.summary}><div><dt>Observed extent</dt><dd>{displayNs(view.extentNs)}</dd></div><div><dt>Plotted spans</dt><dd>{view.plotted} / {view.rows.length}</dd></div></dl>
      <p>Offsets begin at the earliest usable start. Extent ends at the latest usable end. Overlapping spans are not added together. This is not total work, request latency, or a critical path.</p>
      {view.rows.length === 0 ? <p>No recorded spans in this export.</p> : <div className={styles.scroller} role="region" aria-label="Scrollable span intervals" tabIndex={0}>
      <table className={styles.table}><caption>Exact relative times by export order. A point is a zero-duration interval.</caption><thead><tr>{["Span", "Start offset", "End offset", "Duration", "Relative interval / timing note"].map(k => <th key={k} scope="col">{k}</th>)}</tr></thead>
      <tbody>{view.rows.map(r => <tr key={r.ref}><th scope="row">#{r.ref} {r.category}</th><td>{displayNs(r.offsetNs)}</td><td>{displayNs(r.endNs)}</td><td>{displayNs(r.durationNs)}</td>
        <td>{r.issue ? <span>{r.issue}</span> : <><div className={styles.track} aria-hidden="true"><span className={r.durationNs === "0" ? styles.point : styles.bar} style={{left: r.leftPct + "%", width: r.durationNs === "0" ? undefined : r.widthPct + "%"}}/></div><span className="sr-only">{r.durationNs === "0" ? "Point" : "Interval"}</span></>}</td></tr>)}</tbody></table></div>}
    </section>}
    <section className={styles.notes}><h2>How timestamps are read</h2><p>UTC ISO strings ending in Z may have 0–9 fractional digits. Unsigned 18–20 digit strings within the uint64 range are interpreted as Unix nanoseconds. Shorter digit strings are ambiguous unless you explicitly opt in. Numeric JSON values and other formats are not guessed.</p>
      <p>Only complete, non-reversed intervals contribute to the extent. The chart rounds placement for display; table values retain nanosecond precision. Labels use the row number and standard category, not the original names or payloads.</p></section>
  </main>;
}
