"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { diagnosticReport, INVALID_EXPORT, MAX_EXPORT_BYTES, parseExport } from "@/lib/diagnostic-report";

export default function Report() {
  const sequence = useRef(0);
  const [report, setReport] = useState<ReturnType<typeof diagnosticReport> | null>(null);
  const [message, setMessage] = useState("");
  async function readFile(file?: File) {
    const current = ++sequence.current;
    setReport(null);
    if (!file) { setMessage(""); return; }
    if (file.size > MAX_EXPORT_BYTES) { setMessage("Choose a file no larger than 32 MiB."); return; }
    setMessage("Reading on this device…");
    try {
      const result = diagnosticReport(parseExport(await file.text()));
      if (sequence.current !== current) return;
      setReport(result);
      setMessage(`Preview ready: ${result.spanCount} recorded spans, run state ${result.runState}.`);
    } catch {
      if (sequence.current === current) setMessage(INVALID_EXPORT);
    }
  }
  function download() {
    if (!report) return;
    const blob = new Blob([JSON.stringify(report, null, 2) + "\n"], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "branchlight-diagnostic.json";
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return <>
    <nav className="public-nav" aria-label="Primary"><Link className="brand" href="/">◧ <strong>branchlight</strong></Link><Link className="button" href="/app">Open console</Link></nav>
    <main className="public-content" style={{maxWidth: "52rem", margin: "3rem auto", padding: "0 1.25rem"}}>
      <p className="panel-label">LOCAL UTILITY</p><h1>Diagnostic report</h1>
      <p>Show the shape of a recorded run without including its prompts or payloads. Start with a full run JSON export from the console. This utility reads the file in your browser; it does not upload it or change the original.</p>
      <p>Already have two diagnostic reports? <Link href="/report/compare">Compare their recorded counts</Link>.</p>
      <label htmlFor="run-export"><strong>Choose a full run export</strong> (JSON, up to 32 MiB)</label>
      <input id="run-export" type="file" accept=".json,application/json" style={{display:"block", margin:"1rem 0"}} onChange={e => void readFile(e.target.files?.[0])}/>
      <p role="status">{message}</p>
      <h2>What the report includes</h2>
      <p>Span count, run state, ordinal parent links, recorded categories and outcomes, and coarse duration ranges. There are no names, original IDs, exact timestamps, attributes or outputs. Structure and timing can still be recognizable: review the preview before sharing.</p>
      {report && <><h2>JSON preview</h2><pre tabIndex={0} aria-label="Diagnostic JSON preview" style={{maxHeight:"20rem", overflow:"auto", padding:"1rem", background:"var(--surface)"}}>{JSON.stringify(report, null, 2)}</pre>
        <button type="button" className="primary" onClick={download}>Download diagnostic JSON</button></>}
    </main>
  </>;
}
