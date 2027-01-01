# Branchlight

A private JSON trace debugger for agent runs. Send OTLP/HTTP JSON or upload a raw run, inspect the parent/child tree, investigate unpaired declared tool calls, and compare runs of the same normalized task. No model calls, cloud storage, or checkout are part of this release.

## Local setup

Requirements: Node.js 24+ (native TypeScript tests), PostgreSQL, npm. Run on a trusted local machine; dev/start bind to 127.0.0.1.

1. `npm install`
2. Copy `.env.example` to `.env`, set `DATABASE_URL` to your own local PostgreSQL database and set a long random `SESSION_SECRET` for persistent sessions.
3. `npx drizzle-kit push` (the `drizzle.config.ts` file reads `DATABASE_URL` from `.env`).
4. `npm run dev` and open http://localhost:3000.
5. Create an account, project, and copy the one-time ingest key. Under Setup, upload a JSON file or configure your exporter.

Production check (with the local environment configured): `npm exec --no -- next typegen && npm run typecheck && npm run lint && npm test && npm run build`. The platform preview uses `build_and_start`; local production server can be started with `npm run start` after a build.

## Choose a local tool

Open Branchlight on your local machine. The [landing page](http://127.0.0.1:3000/) links these routes; no account or project is needed for any of the following:

| Local route | Starting point |
|---|---|
| [First trace guide](http://127.0.0.1:3000/learn) | A fictional walkthrough and downloadable sample trace |
| [Import preflight](http://127.0.0.1:3000/preflight) | Raw or OTLP JSON shape check before ingestion |
| [Recorded span timing](http://127.0.0.1:3000/timing) | Full run JSON export or fictional timed example |
| [Diagnostic report](http://127.0.0.1:3000/report) | Full run JSON export; creates a reduced diagnostic v1 JSON for local review |
| [Compare diagnostic reports](http://127.0.0.1:3000/report/compare) | Two diagnostic v1 reports; compares aggregate counts |

The four file tools read selected files in the tab after loading and do not upload files or write to the database. A reduced diagnostic report is not anonymization. Use the signed-in [console](http://127.0.0.1:3000/app) for actual ingestion, stored runs, full exports and comparisons of recorded spans.

## Ingest

`POST /api/ingest/otlp` accepts `Content-Type: application/json`, `Authorization: Bearer <project key>` and an OTLP `resourceSpans[]` envelope. JSON only, not protobuf. All OTLP traces start pending because an HTTP batch cannot certify a complete run; subsequent batches with the same trace ID append new spans and repeated span IDs are skipped. Finalize from the tree after the exporter has sent all batches. For raw upload, `POST /api/ingest/raw` accepts the same key or a signed-in browser session with `?projectId=...` and a body like `{"input":"task text","traceId":"unique-id","steps":[{"id":"1","name":"chat","operation":"chat","output":{"tool_calls":[{"id":"c1","function":{"name":"search","arguments":"{}"}}]}}]}`. Raw runs finalize immediately. Unknown attributes remain in the span attributes JSON. Instrument tool execution explicitly if your framework does not do so; a missing span is not proof of non-execution.

**Evidence semantics.** A failed tool span is still an observed attempt; its error outcome is reported separately, including previously stored failed tool spans. An exact tool/call-ID match may be reported while a trace is pending. If no exact match is visible, pending traces remain unresolved. Finalized traces distinguish unique name-only heuristic matches, ambiguous evidence, warnings for absent matching recorded spans, and operator suppression. Suppression never proves external execution. Ambiguous or contradictory evidence remains visible without a false missing-span assertion. Each matched declaration lists its recorded execution span IDs and the subset that failed.

Run comparisons use both runs' actual finalization states and the shared project's suppression list. If either run is pending, status is unavailable, or the comparison is truncated, alignment reports only the recorded spans in each side, not insertions or deletions as established differences; new missing-span warnings are withheld. For two finalized, untruncated runs, warnings still describe missing recorded evidence (not proof of absent real-world execution).

Caps: 1 MB and 200 spans per request; 500 spans per run; 60 ingest requests/minute per project (process-local throttle); 500 new runs/project/calendar month; 3 projects/account. Run storage remains in PostgreSQL until manually deleted; export each run as JSON before deletion. The app is not hardened for an open public multi-tenant deployment: add edge rate limiting and per-request database RLS before exposing it to untrusted traffic. In-memory login and ingest throttles are not distributed across instances.

## Tests

`npm test` runs all focused synthetic unit and CLI suites on Node.js 24, without starting the app, a database or a browser. Use `npm run test:core` for just the classifier/diff assertions. To run the separate HTTP smoke test, start the app on localhost:3000 against a disposable local database, then run `npm run test:http`. It writes sanitized responses to the local ignored `context/http-evidence.json`. Synthetic fixtures under `tests/fixtures/` are test inputs only, not recorded vendor SDK certification and not loaded by the shipped app. No seed data is required.

The integrated commit [`e999f2b4`](https://github.com/AnshRoshan/branchlight/commit/e999f2b4d5bb4733e649f9f3ff70d2a519d4c5bf) passed the [hosted Code quality gate](https://github.com/AnshRoshan/branchlight/actions/runs/53144958223), 59 unit cases and a synthetic local production rehearsal with PostgreSQL (19 HTTP journeys, separate raw-upload regression, and Chromium acceptance checks). These are results for that exact commit, not for every future revision or a production deployment. See the [release checklist](docs/release-checklist.md#integrated-commit-qualification) for scope and rerun instructions.

## Deployment boundary

Deploy with a Node-compatible Next.js host and PostgreSQL. Set `DATABASE_URL` and a durable `SESSION_SECRET`; HTTPS is required for Secure cookies in production. No OAuth, R2, S3, cron, model or payment credentials are read. This release does not promise hosted service availability or automatic retention. Do not infer certification or production readiness. No repository-wide redistribution license is selected yet.

## Source snapshot and status

This is a standalone preview derived from the bounded Branchlight prototype, not the larger experimental hosted product. The source contains no provider traffic, external integrations, real trace data or past run logs. The bundled examples and test fixtures are fictional. Do not upload live secrets or confidential prompts. Run `npm test` for deterministic structural tests; the web/DB journey needs a disposable local PostgreSQL installation. Findings are about recorded spans rather than proof of execution or non-execution.
