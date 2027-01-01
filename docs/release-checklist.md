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

Record exact failing steps, if any. Stop the app and database processes you started and dispose only of the fresh rehearsal database/fixtures according to your local procedure. Do not delete an existing database.

## 4. Dependency and verification evidence

These are branch-specific results reported in the linked PR descriptions, not this document's own test run:

| PR | Reported tested scope | Still required for combined candidate |
|---|---|---|
| [#1 — evidence semantics and console lifecycle](https://github.com/AnshRoshan/branchlight/pull/1), `9618744` | 17 unit tests, lint/type/build, 19 synthetic production HTTP journeys on disposable PostgreSQL, and local Chromium interaction/regressions | Frozen-dependency integrated qualification |
| [#2 — reproducible npm resolution](https://github.com/AnshRoshan/branchlight/pull/2), `a19a957` | Clean frozen Windows install/type/build and 4 baseline unit cases; separate static checks and cloud baseline unit checks | Integrated lint/build, complete tests, database and browser acceptance |
| [#8 — raw input fidelity](https://github.com/AnshRoshan/branchlight/pull/8), `bae6f80` | 10 unit cases, focused lint/typecheck, build, 18 baseline HTTP journeys plus opt-in raw-upload regression on disposable PostgreSQL | Combined acceptance |
| [#9 — quality gate](https://github.com/AnshRoshan/branchlight/pull/9), `5143a45` | Local Linux compatibility check of #1 source with #2 lockfile: frozen install, 17 tests, typegen/typecheck/lint/build. Proposed hosted gate depends on #2. | Gate on exact combined candidate, plus separate database/browser acceptance |
| [#11 — parent-first tree](https://github.com/AnshRoshan/branchlight/pull/11), `2ed7398` | 23 unit cases, lint/type/build, local Chromium with synthetic intercepted responses, same-run retention and project-scope reset | Combined acceptance with real disposable database |
| [#12 — first trace guide](https://github.com/AnshRoshan/branchlight/pull/12), `2e401ba` | 6 unit cases, focused lint/build, Chromium keyboard and download checks at three viewports | Combined acceptance, including optional fixture upload |
| [#13 — local diagnostic report](https://github.com/AnshRoshan/branchlight/pull/13), `22664f8` | 9 unit/CLI cases, typegen/typecheck/focused lint/build, offline Chromium preview/download at desktop/mobile size | Combined acceptance, including full synthetic console export as report input |

These PRs were separate/unmerged when this checklist was prepared. For an approved integration, include #1 before #11 (the tree is stacked on the evidence changes) and #2 before #9 (the quality gate is stacked on the lockfile). #8, #10, #12 and #13 are independent branches based on main. Check current refs, dependencies, overlap and review status before integrating or qualifying any candidate; do not assume this snapshot is current. The branch-specific and partial integrated checks do not exercise a live provider.

A release record should identify the exact commit, dependency install and platform, test counts, genuine browser steps, pass/fail status and untested limits. Do not mark combined acceptance complete just because the individual PRs passed.

## Local-only release boundary

This is a bounded private/local trace inspector distributed as a source preview. It does not call models, run tools on the user's behalf, access third-party traces, archive to cloud storage or provide a hosted service. Keep local caps and data controls documented as such. Avoid claiming production readiness, telemetry completeness, anonymization, actual external execution or guaranteed detection. Real traces can contain personal or confidential data; only use data you are authorized to inspect.
