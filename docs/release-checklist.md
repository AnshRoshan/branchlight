# Local release-readiness checklist

Branchlight is a local-first debugger for **recorded** JSON trace evidence. This checklist is for a maintainer qualifying a specific candidate on a trusted machine. A pull request's own green tests do not qualify a different or combined commit.

## 1. Isolate the rehearsal

- [ ] Record the candidate commit SHA (`git rev-parse HEAD`) and included PRs. Do not use a dirty checkout.
- [ ] Confirm Node.js 24+, npm and a running, disposable local PostgreSQL instance. If the candidate includes the lockfile from [#2](https://github.com/AnshRoshan/branchlight/pull/2), install from it with `npm ci --ignore-scripts --no-audit --no-fund`. The earlier unpinned baseline used `npm install`; a fresh frozen install requires the lockfile.
- [ ] Create a fresh empty test database on that local instance with your usual PostgreSQL tooling. Copy `.env.example` to the ignored `.env` file. Set `DATABASE_URL` to the disposable loopback database, and replace the placeholder `SESSION_SECRET` with a long random value. Do not point this procedure at an existing database or use production credentials.
- [ ] Verify the database target locally before running `npx drizzle-kit push`, which changes the schema of the configured database. Both schema setup and application startup require `DATABASE_URL`. Run the build with the appropriate local environment as well.
- [ ] Use fictitious accounts, trace IDs, task text and payloads only. Do not commit `.env`, real trace exports, raw browser logs, session cookies or ingest keys. No external model/service accounts are needed.

## 2. Check the exact candidate

With the local environment configured, run each from the repository root. Every command should exit successfully before calling the candidate ready.

```sh
npm exec --no -- next typegen
npm run typecheck
npm run lint
node --test "tests/**/*.test.{ts,mts,js,mjs}"
npm run build
```

The explicit Node.js 24 test glob covers the classifier/diff suite and any additional focused test files under `tests/`; the baseline `npm test` invokes only `tests/core.test.ts`. See the [Node.js test runner documentation](https://nodejs.org/download/release/latest-v24.x/docs/api/test.html#running-tests-from-the-command-line).

In one terminal, run `npm run start` after the build. The checked-in dev and start scripts bind to `127.0.0.1`; use the local console at `http://127.0.0.1:3000/app`. Alternatively, use `npm run dev` while developing, but distinguish a development check from a production-build rehearsal. Production session cookies are Secure; do not treat serving the app over HTTP off loopback as supported production use.

In a separate terminal, after confirming the target is the disposable local instance, run:

```sh
npm run test:http
```

The smoke test defaults to `http://127.0.0.1:3000`. Ensure no inherited `BASE_URL` points elsewhere. This creates synthetic accounts, projects and runs in the database and writes a local ignored `context/http-evidence.json`. Keep the file local. The smoke test does not replace all browser acceptance checks. If #8's `tests/raw-step-http.mjs` is included, run its opt-in synthetic integration check against the same disposable instance with `BRANCHLIGHT_DISPOSABLE=1` and `BASE_URL=http://127.0.0.1:3000` in the process environment; then run `node tests/raw-step-http.mjs`.

## 3. Rehearse the user journey

Use a fresh fictional project and the bundled `tests/fixtures/run-a.json` and `tests/fixtures/run-b.json`. Verify the following on the actual candidate:

- [ ] Sign up/in, create a project, and upload both fixtures under Setup. The two traces appear in the project's run list; the raw imports are finalized. Select and inspect spans and the exact **recorded** parent references.
- [ ] Inspect the recorded tool declaration in A with a matching span. In B, inspect the absent matching span warning. If [#1](https://github.com/AnshRoshan/branchlight/pull/1) is included, also exercise its synthetic failed-attempt and pending/finalized evidence cases: a recorded failed attempt is not a missing attempt; a pending unmatched declaration stays unresolved. Finalization means the operator says ingestion is complete, not proof of what actually happened.
- [ ] Compare A and B. The normalized task fingerprint is a grouping heuristic, not proof of equivalent intent. Alignment and its prioritized per-span changes should be read as recorded differences, not exhaustive semantic equivalence.
- [ ] Export the fixture run, inspect the JSON locally and verify manual deletion of a **disposable synthetic run only**. Full export can contain confidential payloads; it must not be described as sanitized.
- [ ] If [#11](https://github.com/AnshRoshan/branchlight/pull/11) is included, check the recorded parent-first tree, visible unresolved relationships, keyboard traversal, and same-run selection preservation. Switching projects or deleting the selected run must reset the selection; peer ordering is not chronology.
- [ ] If [#12](https://github.com/AnshRoshan/branchlight/pull/12) is included, open `http://127.0.0.1:3000/learn` from the landing page. Inspect the three fictional field-notebook spans, the matching recorded `search_index` span and the absent matching `read_note` span. Open the raw JSON disclosure and download `field-notes.json` (served at `/examples/field-notes.json`). Visiting the guide and downloading must not create a run or execute a tool. Optionally upload this fixture through Setup in a new disposable project to exercise the separate persisted journey.
- [ ] If [#13](https://github.com/AnshRoshan/branchlight/pull/13) is included, save a full **synthetic run export** from the console and open `http://127.0.0.1:3000/report`. Choose the full export (not an ingest file or OTLP batch), inspect the JSON preview, then choose Download diagnostic JSON. Check that only the versioned schema, ordinal links, coarse timing/categories/outcomes and counts are present. An invalid next file must not retain the previous download. For an alternative offline workflow, run `node scripts/diagnostic-report.mts < full-export.json > diagnostic.json` with distinct local input/output paths; check exit status. See [the report guide in #13](https://github.com/AnshRoshan/branchlight/blob/22664f8334244a6ae32dd915dcaa2146c6acb78f/docs/diagnostic-report.md). This projection is **not anonymization**; review before sharing.
- [ ] For all included feature PRs, exercise their own acceptance criteria and additional focused test paths. Do not confuse a preview or local file transformation with a persisted console journey.

### Second-wave demo: choose the route that matches your file

- [ ] Start at [the local landing page](http://127.0.0.1:3000/). Follow the links to [the first trace guide](http://127.0.0.1:3000/learn), [import preflight](http://127.0.0.1:3000/preflight), [recorded timing](http://127.0.0.1:3000/timing), [diagnostic report](http://127.0.0.1:3000/report) and [diagnostic comparison](http://127.0.0.1:3000/report/compare) without signing in. Verify local tools are distinguished from the stored-run console and the reduced report is not presented as anonymous.

| Starting point | Local route and expected result |
|---|---|
| Raw `steps` or OTLP `resourceSpans` JSON | **`/preflight`**: use either example or choose a file up to 1 MiB. A repeated span ID in one OTLP trace is counted as a repeat, not as another unique span. A raw step-ID collision needs attention. No run is created. Recognized shape does not promise successful ingestion. |
| A saved run in your disposable project | **`/app` → Runs → open run**: press `/` to focus Find. Search a span name, kind or status; distinguish matches from ancestor context. Press Enter / Shift+Enter to move between matches and Escape to clear. Find does not search payloads, other runs or your database. |
| A **full console JSON export** or the built-in timed example | **`/timing`**: compare recorded intervals against the text table. The example includes overlap, a zero-duration point and a missing endpoint. With an untimed export, expect missing timestamps, not an invented timeline. The extent is earliest usable start to latest usable end, not summed work, latency or a critical path. |
| Two **diagnostic v1 reports** | **`/report/compare`**: first project each full export via `/report`, then choose Before and After. Review count differences. Reordering or renumbering equivalent spans must not create differences. Try an unsupported version: the result must clear. This does not pair spans, infer regressions or compare raw payloads. |

These file operations take place in the tab after the page loads. Importing through Setup, retrieving a saved run and exporting from the console are separate operations that use the local server. Use only fictional data to rehearse or demonstrate; a reduced diagnostic report is not a guarantee of anonymity.

Record exact failing steps, if any. Stop the app and database processes you started and dispose only of the fresh rehearsal database/fixtures according to your local procedure. Do not delete an existing database.

## 4. Dependency and verification evidence

### Individual PR snapshots

The linked PR descriptions report these separate checks; they do not by themselves qualify a combined commit.

| PR and tested head | Reported tested scope |
|---|---|
| [#1 — evidence semantics and console lifecycle](https://github.com/AnshRoshan/branchlight/pull/1), `96187441` | 17 unit tests, lint/type/build, 19 synthetic production HTTP journeys on disposable PostgreSQL, and local Chromium interaction/regressions |
| [#2 — reproducible npm resolution](https://github.com/AnshRoshan/branchlight/pull/2), `a19a9577` | Clean frozen Windows install/type/build and 4 baseline unit cases; separate static checks and cloud baseline unit checks |
| [#8 — raw input fidelity](https://github.com/AnshRoshan/branchlight/pull/8), `bae6f80b` | 10 unit cases, focused lint/typecheck, build, 18 baseline HTTP journeys plus opt-in raw-upload regression on disposable PostgreSQL |
| [#9 — quality gate](https://github.com/AnshRoshan/branchlight/pull/9), `5143a45b` | Local Linux compatibility check of #1 source with #2 lockfile: frozen install, 17 tests, typegen/typecheck/lint/build. Proposed hosted gate depends on #2. |
| [#10 — release checklist](https://github.com/AnshRoshan/branchlight/pull/10), `80b8f178` | Standalone documentation only; exact content/readback and dependency/command references checked |
| [#11 — parent-first tree](https://github.com/AnshRoshan/branchlight/pull/11), `2ed73983` | 23 unit cases, lint/type/build, local Chromium with synthetic intercepted responses, same-run retention and project-scope reset |
| [#12 — first trace guide](https://github.com/AnshRoshan/branchlight/pull/12), `2e401ba5` | 6 unit cases, focused lint/build, Chromium keyboard and download checks at three viewports |
| [#13 — local diagnostic report](https://github.com/AnshRoshan/branchlight/pull/13), `22664f83` | 9 unit/CLI cases, typegen/typecheck/focused lint/build, offline Chromium preview/download at desktop/mobile size |

### Combined local qualification (passing)

The [QA rehearsal recorded in #9](https://github.com/AnshRoshan/branchlight/pull/9) tested a disposable local overlay of **all eight exact PR snapshots above** without merging any remote refs. This is passing evidence for those combined sources, not a hosted result for a single merged Git commit.

- Linux, Node 24.24.0 / npm 11.21.3: fresh frozen dependency installation (390 packages), Next type generation, TypeScript typecheck and lint all passed. **36/36 unit tests**, no skips; production build and static generation **11/11 pages** passed.
- Fresh disposable loopback PostgreSQL 18.6, production Next server: **19/19 baseline HTTP journeys**, plus the separate opt-in raw-upload/no-partial-write/replay regression passed.
- Chromium on that production server: fictional signup/project creation, raw upload, parent-before-child despite reversed recorded input order, keyboard-driven inspector, full synthetic console export into the local `/report` preview (original synthetic IDs and names absent), `/learn` disclosure, and sign-out passed; no page errors.
- Local test services were stopped after verification. No production database, confidential trace, hosted deployment or external model/tool execution was involved.

The combined rehearsal included this checklist at `80b8f178`; the later documentation-only revision adds the reported results without changing the verified application or test sources.

### Integration and remaining checks

The original PRs were separate/unmerged when the earlier checklist was prepared. The integration included #1 before #11 (the tree is stacked on the evidence changes) and #2 before #9 (the quality gate is stacked on the lockfile). The branch dependency and source manifests below are historical records; check current refs, dependencies and overlap when qualifying a new candidate.

The [standalone hosted workflow on #9](https://github.com/AnshRoshan/branchlight/actions/runs/53140593866) passed installation, types, tests and production build, but failed lint on two pre-existing React lifecycle findings on the isolated #2 base. #1 contains the corresponding fixes, and lint passed in the local combined rehearsal. Do not disable rules or call the standalone hosted run green; rerun the gate against the actual integrated SHA and verify the expected feature set. Record any source changes since the tested overlay and repeat the affected acceptance checks (including full local HTTP/browser checks when appropriate).

**Local tool discoverability:** the landing-page links and the route checklist above distinguish a console full export, a local diagnostic projection and a comparison of diagnostic v1 reports. Keep those operations visibly distinct; never add automatic sharing.

A release record should identify the exact integrated commit, dependency install and platform, test counts, genuine browser steps, pass/fail status and untested limits. A passing local overlay does not replace this integrated commit's own hosted quality result.

### Second-wave dependency order and tested heads

| Issue → PR | Prerequisite | Head in local rehearsal |
|---|---|---|
| [#14](https://github.com/AnshRoshan/branchlight/issues/14) → [#18: import preflight](https://github.com/AnshRoshan/branchlight/pull/18) | #8 (raw-step integrity) | `3595149c` |
| [#15](https://github.com/AnshRoshan/branchlight/issues/15) → [#19: tree Find](https://github.com/AnshRoshan/branchlight/pull/19) | #1 → #11 (recorded tree) | `77086989` |
| [#16](https://github.com/AnshRoshan/branchlight/issues/16) → [#20: diagnostic comparison](https://github.com/AnshRoshan/branchlight/pull/20) | #13 (diagnostic v1) | `d48233e5` |
| [#17](https://github.com/AnshRoshan/branchlight/issues/17) → [#22: recorded timing](https://github.com/AnshRoshan/branchlight/pull/22) | Based on main | `c6df2d0f` |
| [#21](https://github.com/AnshRoshan/branchlight/issues/21) → [#23: OTLP JSON full success](https://github.com/AnshRoshan/branchlight/pull/23) | #1 (smoke-test baseline) | `3d4df983` |

**OTLP receiver check:** Send synthetic data only to the local JSON endpoint. Initial, appended and replayed batches on a pending trace must each return HTTP 200, `application/json`, and exactly `{}`. Confirm the two unique spans persisted, no replay duplicates, pending status until explicit finalization, and the unchanged 409 for subsequent writes. Raw ingest still returns the application envelope: 201 for a new run, 200 for a duplicate. This check covers the [OTLP JSON full-success response](https://opentelemetry.io/docs/specs/otlp/#full-success-1), not a particular exporter, protobuf transport, partial-success/error response formats or full OTLP certification.

#### What passed on the thirteen-PR local overlay

The final local rehearsal combined the following specific GitHub heads. This is a source snapshot manifest, **not** a merge commit, hosted CI result, deployment or acceptance test on customer data.

```text
#1   96187441fd107ed1c14b68a9f050711a455b8266
#2   a19a9577d0d050da23cb6b9bba7846eec34b06af
#8   bae6f80b716280b8e5e87091de9d20a2e6e65ceb
#9   5143a45b0e9ac22b1070b09c168300c97051f333
#10  ddef12ec3fc41b08d2a1705de48b3b00a24d7de0
#11  2ed73983fe02fd869d001e9df34302a89e4c0d37
#12  2e401ba5055a50ce4d4722ce3c35dc87a1c21164
#13  22664f8334244a6ae32dd915dcaa2146c6acb78f
#18  3595149c578bbe018d90c491abd56c975724dba8
#19  77086989ccd70eb6e945895b92598cf4581ce80e
#20  d48233e57ac09a89feee183958db21ef35e3aa6b
#22  c6df2d0fe6b8dd622a4cb94fd3095242bd7a62f7
#23  3d4df9839368d1281b0930cb20c72fa7c959f77f
```

- **Build:** Next route type generation, standalone TypeScript, lint, **59/59** unit cases (none skipped), and production build (**14/14** static-generation entries) passed.
- **Real local persistence and HTTP:** A fresh disposable PostgreSQL 18.6 database and production Next server on loopback passed all **19** updated HTTP journeys, including the JSON receiver contract above. The separate raw-step rejection/no-partial-write/replay regression also passed.
- **Browser:** Chromium went from fictional signup/project and raw upload to Find in a stored run, full console export, timing and diagnostic projection/comparison, `/learn`, and sign-out. It distinguished a 5 ns extent from a 1 ns child offset, zero/missing/reversed intervals, and confirmed reordered equivalent reports produced zero aggregate deltas. An unsupported v2 replacement cleared the result. No page errors or post-load network requests were observed during local file inspection.
- The included #10 was `ddef12ec`. This later checklist edit records results and changes no application/test code. Retest the **actual** integrated commit, including the hosted quality gate, before release.

### Integrated commit qualification

The actual merged [commit `e999f2b4d5bb4733e649f9f3ff70d2a519d4c5bf`](https://github.com/AnshRoshan/branchlight/commit/e999f2b4d5bb4733e649f9f3ff70d2a519d4c5bf), containing all thirteen PRs above, was qualified directly from a fresh checkout:

- **Hosted:** the [Code quality push run 53144958223](https://github.com/AnshRoshan/branchlight/actions/runs/53144958223) completed successfully on that exact SHA.
- **Local:** fresh frozen install (390 packages), 59/59 focused unit cases with zero skips, and a production build with 14/14 static-generation entries passed.
- **Persistence and HTTP:** production Next on loopback with a fresh disposable PostgreSQL 18.6 database passed all 19 synthetic HTTP journeys and the separate raw-upload no-partial-write/corrected-upload/replay regression.
- **Chromium:** fictional signup, project creation, raw upload, tree and keyboard inspector, stored-run Find, full export to local diagnostic report, raw and OTLP preflight, recorded timing including 5 ns extent and invalid intervals, diagnostic comparison (including equivalent report reorder and invalid replacement), first trace guide, and logout passed. No page errors or post-load network requests were observed in preflight, timing or diagnostic comparison file operations.

The application and test sources matched the thirteen-PR overlay; its sole tracked-file difference was this checklist. These results qualify the linked commit, not later changes. Recheck the exact candidate after subsequent edits. The verification used fictional inputs only; no production deployment, real trace, vendor SDK certification or live customer data was involved.

## Local-only release boundary

This is a bounded private/local trace inspector distributed as a source preview. It does not call models, run tools on the user's behalf, access third-party traces, archive to cloud storage or provide a hosted service. Keep local caps and data controls documented as such. Avoid claiming production readiness, telemetry completeness, anonymization, actual external execution or guaranteed detection. Real traces can contain personal or confidential data; only use data you are authorized to inspect.
