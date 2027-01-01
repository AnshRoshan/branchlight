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

PRs were separate/unmerged when this checklist was prepared. For an approved integration, include #1 before #11 (the tree is stacked on the evidence changes) and #2 before #9 (the quality gate is stacked on the lockfile). #8, #10, #12 and #13 are independent branches based on main. Check current refs, dependencies and overlap before qualifying any candidate.

The [standalone hosted workflow on #9](https://github.com/AnshRoshan/branchlight/actions/runs/53140593866) passed installation, types, tests and production build, but failed lint on two pre-existing React lifecycle findings on the isolated #2 base. #1 contains the corresponding fixes, and lint passed in the local combined rehearsal. Do not disable rules or call the standalone hosted run green; rerun the gate against the actual integrated SHA and verify the expected feature set. Record any source changes since the tested overlay and repeat the affected acceptance checks (including full local HTTP/browser checks when appropriate).

**Nonblocking usability follow-up after integration:** [#13](https://github.com/AnshRoshan/branchlight/pull/13) documents the local `/report` route and this checklist provides the direct path. Make the report easier to discover beside the console's full JSON export or from navigation after the tree/console changes are integrated. Keep full export and local projection visibly distinct; never add automatic sharing.

A release record should identify the exact integrated commit, dependency install and platform, test counts, genuine browser steps, pass/fail status and untested limits. A passing local overlay does not replace this integrated commit's own hosted quality result.

## Local-only release boundary

This is a bounded private/local trace inspector distributed as a source preview. It does not call models, run tools on the user's behalf, access third-party traces, archive to cloud storage or provide a hosted service. Keep local caps and data controls documented as such. Avoid claiming production readiness, telemetry completeness, anonymization, actual external execution or guaranteed detection. Real traces can contain personal or confidential data; only use data you are authorized to inspect.
