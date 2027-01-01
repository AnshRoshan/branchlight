import type { Metadata } from 'next';
import Link from 'next/link';

import example from '../../../public/examples/field-notes.json';
import { analyze, normalizeRaw } from '@/lib/core';
import styles from './guide.module.css';

export const metadata: Metadata = {
  title: 'Read your first trace · Branchlight',
  description: 'Follow the recorded evidence in one fictional trace. No account or upload needed.',
};

const spans = normalizeRaw(example);
const report = analyze(spans, true);
const sampleUrl = '/examples/field-notes.json';

export default function LearnPage() {
  return (
    <>
      <header className={styles.header}>
        <nav aria-label="Guide navigation" className={styles.nav}>
          <Link href="/" className={styles.home}>Branchlight</Link>
          <Link href="/app">Open console →</Link>
        </nav>
      </header>
      <main className={styles.guide}>
        <p className={styles.kicker}>Field guide <span>/</span> 01</p>
        <h1>Read your first trace.</h1>
        <p className={styles.lead}>
          A model asked for two tools. Which one left a matching record?
          Follow a fictional field-notebook run from the model’s request to the evidence.
        </p>
        <p className={styles.boundary}>Read-only example · No sign-in, upload or model call</p>

        <section aria-labelledby="trace-heading" className={styles.section}>
          <div className={styles.heading}>
            <p className={styles.kicker}>01 / Read the tree</p>
            <h2 id="trace-heading">Three spans, one run</h2>
            <p>A span is one recorded operation. The two indented steps belong to the same parent run.</p>
          </div>
          <figure className={styles.trace}>
            <figcaption>Task <span>{example.input}</span></figcaption>
            <ol aria-label="Recorded spans">
              {spans.map((span) => (
                <li key={span.spanId} className={span.parentSpanId ? styles.child : undefined}>
                  <span aria-hidden="true" className={styles.mark}>{span.parentSpanId ? '└' : '●'}</span>
                  <span><strong>{span.name}</strong><code>{span.operation}</code></span>
                </li>
              ))}
            </ol>
          </figure>
        </section>

        <section aria-labelledby="evidence-heading" className={styles.section}>
          <div className={styles.heading}>
            <p className={styles.kicker}>02 / Inspect the evidence</p>
            <h2 id="evidence-heading">Follow the call ID</h2>
            <p>A declaration says what the model requested. Open each one to see what the trace actually recorded.</p>
          </div>
          <div className={styles.evidence}>
            {report.calls.map((call) => {
              const execution = spans.find((span) => span.kind === 'tool' && span.callId === call.callId && span.toolName === call.toolName);
              return (
                <details key={call.callId}>
                  <summary><code>{call.toolName}</code><span>Call ID: {call.callId}</span></summary>
                  {execution ? (
                    <p><strong>Matching span recorded.</strong> The span “{execution.name}” carries the same tool name and call ID. That is evidence of a recorded attempt.</p>
                  ) : (
                    <p><strong>No matching span recorded.</strong> No tool span in this finalized sample carries this call ID. The tool might not have run, or the exporter might not have recorded it. The trace alone cannot distinguish those cases.</p>
                  )}
                </details>
              );
            })}
            <p className={styles.note}>This raw sample finalizes on upload. OTLP batches stay pending until you finalize the run; later batches may add evidence.</p>
          </div>
        </section>

        <section aria-labelledby="try-heading" className={styles.section}>
          <div className={styles.heading}>
            <p className={styles.kicker}>03 / Try it locally</p>
            <h2 id="try-heading">Inspect the source</h2>
            <p>This is the exact fictional JSON used above. Downloading it does not create a project or save a run.</p>
          </div>
          <div className={styles.try}>
            <details><summary>View raw JSON</summary><pre>{JSON.stringify(example, null, 2)}</pre></details>
            <ol>
              <li><a href={sampleUrl} download="field-notes.json">Download field-notes.json</a>.</li>
              <li>In your local <Link href="/app">console</Link>, sign in or create an account and select a project.</li>
              <li>Under <strong>Setup</strong>, upload the file, then open the run. Start by selecting “Choose lookup tools”.</li>
            </ol>
          </div>
        </section>
      </main>
    </>
  );
}
