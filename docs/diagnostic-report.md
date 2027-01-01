# Export a content-minimized diagnostic report

The console’s run JSON export is a **full export**, including recorded attributes, inputs, outputs and identifiers. Keep that file private. To obtain a smaller structural report, open **/report** on your local Branchlight instance (for example, http://localhost:3000/report), choose the full export, review the JSON preview, then select **Download diagnostic JSON**. The page processes the selected file on your device. There is no upload, database operation, sharing link or automatic transmission. No sign-in is needed to transform a file you already have; this does not grant access to any stored runs.

Alternatively, with Node 24+ from the repository root:

```sh
node scripts/diagnostic-report.mts < full-export.json > diagnostic.json
```

Use a **different output file**; shell redirection truncates the destination before the command runs. Check the exit status before using the output. The CLI needs no npm packages or running server. Input is a single full run export (not a raw upload or OTLP batch), at most 32 MiB and 500 spans.

## Schema: branchlight.diagnostic.v1

- `runState`: recorded `pending`, `finalized`, or `unknown`; `spanCount` counts rows in this export, not actions in the world.
- `spans[].ref`: one-based ordinal in export order, meaningful only within this report. `parent` is `root` for an explicit null parent; `recorded` and numeric `parentRef` for an unambiguous match; `not-recorded` for no match; `ambiguous` for multiple matches; otherwise `unknown`. Non-recorded references have null `parentRef`. Links represent recorded relationships even when cyclic; they are not inferred or repaired.
- `category`: recorded decision, tool, handoff, retry, other, or unknown. `outcome`: recorded ok, error, or unknown. Legacy error-kind spans without a recognized category remain unknown.
- `durationBucket`: elapsed time rounded down to a range (<1 ms, 1–<10 ms, 10–<100 ms, 100–<1000 ms, 1–<10 s, or 10 s+). Only full 18–19 digit epoch nanosecond pairs or UTC ISO timestamps in second/millisecond precision are recognized. Missing, ambiguous or reversed times are unknown.

The report excludes original IDs, names, hashes, prompts, declarations, attributes, tool results and exact timestamps. It is a projection, **not anonymization**. Span topology, timing ranges, outcomes and counts can still be recognizable. Inspect the output before sharing; a missing or failed recorded span is not proof of what actually executed.

Test this feature with `node --test tests/diagnostic-report.test.ts`.
