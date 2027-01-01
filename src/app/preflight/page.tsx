'use client';

import Link from 'next/link';
import { useRef, useState } from 'react';
import { MAX_BYTES, oversized, preflight, type PreflightResult } from '@/lib/import-preflight';

const raw = '{"steps":[{"id":"outline"},{"id":"proof","parentId":"outline"}]}';
const otlp = '{"resourceSpans":[{"scopeSpans":[{"spans":[{"traceId":"fiction","spanId":"one"},{"traceId":"fiction","spanId":"two"}]}]}]}';

export default function PreflightPage() {
  const [result, setResult] = useState<PreflightResult | null>(null);
  const [busy, setBusy] = useState(false);
  const token = useRef(0);
  function show(value: PreflightResult | null) {
    token.current++; setBusy(false); setResult(value);
  }
  async function inspect(file?: File) {
    if (!file) return;
    if (file.size > MAX_BYTES) { show(oversized()); return; }
    const id = ++token.current;
    setResult(null); setBusy(true);
    try {
      const text = await file.text();
      if (id === token.current) setResult(preflight(text));
    } catch {
      if (id === token.current) setResult({ ok:false, format:'Unknown', issue:'Could not read this file. Choose another JSON file.' });
    } finally { if (id === token.current) setBusy(false); }
  }
  return <main className="content narrow" style={{maxWidth:800,margin:'0 auto'}}>
    <Link href="/" prefetch={false}>← Branchlight</Link>
    <header style={{margin:'30px 0 24px'}}><span className="section-title">LOCAL TOOLS / IMPORT</span>
      <h1>JSON import preflight</h1><p>Check a fictional raw run or OTLP/HTTP JSON batch before ingest. Files stay in this tab: nothing is uploaded, saved, or sent to a model.</p></header>
    <section className="setting-card" aria-labelledby="choose"><h2 id="choose">Choose a local file</h2>
      <label>Trace JSON (up to 1 MiB)
        <input type="file" accept=".json,application/json" style={{maxWidth:'100%'}} onChange={e=>{const file=e.currentTarget.files?.[0];e.currentTarget.value='';void inspect(file);}}/>
      </label>
      <p>No file handy? Try a small fictional example.</p>
      <div style={{display:'flex',flexWrap:'wrap',gap:8}}>
        <button type="button" onClick={()=>show(preflight(raw))}>Try raw example</button>
        <button type="button" onClick={()=>show(preflight(otlp))}>Try OTLP example</button>
        <button type="button" onClick={()=>show(null)} disabled={!busy && !result}>Clear</button></div>
    </section>
    <section className="setting-card" aria-labelledby="summary"><h2 id="summary">Shape summary</h2>
      <div role="status" aria-live="polite" aria-atomic="true">{busy ? 'Reading file locally…' : !result ? 'No file checked.' : !result.ok ?
        <><strong>{result.format} · Needs attention</strong><p>{result.issue}</p></> :
        <><strong>{result.format} · Recognized shape</strong>{result.format === 'Raw run' ?
          <p>{result.steps} step entries in one run. Raw imports finalize on ingest.</p> :
          <><p>{result.resources} resource groups · {result.scopes} scopes · {result.spans} span entries · {result.traces} distinct trace IDs · {result.repeats} repeated entries within this file.</p>
          <p>{result.spans === 0 ? 'Empty OTLP export: there are no recorded spans and no run to create or finalize.' : 'OTLP runs stay pending until explicitly finalized. A batch does not prove a complete run.'}</p></>}</>}
      </div>
    </section>
    <p>This is a structural preview, not complete schema validation or proof of execution. It does not check project access, stored duplicates, quotas or server acceptance. To ingest, use Setup in your local workspace.</p>
  </main>;
}
