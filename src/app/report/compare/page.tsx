"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { compareReports, INVALID_REPORT, MAX_REPORT_BYTES, parseReportText, type Group, type Summary } from "@/lib/report-comparison";
import styles from "./compare.module.css";

const titles: Record<Group,string> = {category:"Recorded categories", outcome:"Recorded outcomes", parent:"Parent relationships", durationBucket:"Duration ranges"};
const sign = (n: number) => n > 0 ? `+${n}` : String(n);

function ReportFile({title, id, onRead}: {title: string; id: string; onRead: (value: Summary | null) => void}) {
  const [message, setMessage] = useState("No report selected.");
  const latest = useRef(0);
  async function pick(file?: File) {
    const sequence = ++latest.current;
    onRead(null);
    if (!file) { setMessage("No report selected."); return; }
    if (file.size > MAX_REPORT_BYTES) { setMessage("Choose a JSON report no larger than 1 MiB."); return; }
    setMessage("Reading locally…");
    try {
      const summary = parseReportText(await file.text());
      if (sequence !== latest.current) return;
      onRead(summary);
      setMessage(`Ready: ${summary.total} recorded spans · ${summary.state}.`);
    } catch {
      if (sequence === latest.current) setMessage(INVALID_REPORT);
    }
  }
  return <div className={styles.picker}>
    <label htmlFor={id}><strong>{title} report</strong></label>
    <input id={id} type="file" accept="application/json,.json" aria-describedby={id+"-status"} onChange={e=>void pick(e.currentTarget.files?.[0])}/>
    <p id={id+"-status"} role="status">{message}</p>
  </div>;
}
export default function ComparePage() {
  const [before, setBefore] = useState<Summary | null>(null);
  const [after, setAfter] = useState<Summary | null>(null);
  const result = before && after ? compareReports(before, after) : null;
  return <>
    <nav className="public-nav" aria-label="Primary"><Link className="brand" href="/">◧ <strong>branchlight</strong></Link><Link href="/report">Report generator</Link></nav>
    <main className={styles.main}>
      <p className={styles.eyebrow}>LOCAL UTILITY / DIAGNOSTICS</p>
      <h1>Compare diagnostic reports</h1>
      <p>Pick two <Link href="/report">diagnostic v1 reports</Link>, not full run exports. Only aggregate counts are compared. Files stay in this browser tab; nothing is uploaded or saved.</p>
      <div className={styles.pickers}><ReportFile title="Before" id="before" onRead={setBefore}/><ReportFile title="After" id="after" onRead={setAfter}/></div>
      <p>“Before” and “After” describe your chosen order, not verified chronology or task identity. A pending report may be incomplete. Unknown means the source did not establish the value.</p>
      <p role="status" className={styles.note}>{result ? "Comparison ready." : "Choose both valid reports to see changes."}</p>
      {result && <section aria-labelledby="summary"><h2 id="summary">Observed differences</h2>
        <p>Recorded spans: <strong>{result.totals.before} → {result.totals.after}</strong> (change {sign(result.totals.delta)}). Run state: <strong>{result.states.before} → {result.states.after}</strong>.</p>
        <p>Change = After minus Before. Positive counts are not evidence that individual spans were inserted, nor do negative counts prove removal. No span IDs are matched.</p>
        {result.groups.map(group=><table key={group.key} className={styles.table}>
          <caption>{titles[group.key]}</caption>
          <thead><tr>{["Value","Before","After","Change"].map(s=><th key={s} scope="col">{s}</th>)}</tr></thead>
          <tbody>{group.rows.map(row=><tr key={row.label}><th scope="row">{row.label}</th><td>{row.before}</td><td>{row.after}</td><td>{sign(row.delta)}</td></tr>)}</tbody>
        </table>)}
      </section>}
    </main>
  </>;
}
