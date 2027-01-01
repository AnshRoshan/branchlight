# Compare two diagnostic reports locally

1. In the console, export each run separately, then visit `/report` to generate each **diagnostic v1** report. Do not select full run exports on the comparison screen.
2. Open `/report/compare` and choose **Before report** and **After report** in the order you want. Each file must be valid canonical v1 JSON, at most 1 MiB with at most 500 recorded spans. The files are read locally in the browser, with no upload or storage.
3. Read the two run states and the recorded totals. The four tables show counts by category, outcome, parent relationship and duration bucket. **Change = After − Before**. Replacing a file clears the result until both inputs are valid again.

Example: two recorded tool spans in Before and three in After give a tool count change of +1. This does not prove an additional tool executed. Before/After does not establish time order, comparable tasks or identities. Pending and unknown states are displayed as such. Ordinals are local to each report; no cross-file span matching, chronological reconstruction, graph comparison, exact timings or payload analysis is performed.

The comparison accepts only the v1 report fields and enumerations, not arbitrary extensions. Refer to the [report guide](./diagnostic-report.md) for source, scope and privacy limitations. A minimized report may still reveal recognizable structural patterns.
