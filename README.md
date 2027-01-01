# Branchlight

A private JSON trace debugger for agent runs. Send OTLP/HTTP JSON or upload a raw run, inspect the parent/child tree, investigate unpaired declared tool calls, and compare runs of the same normalized task. No model calls, cloud storage, or checkout are part of this release.

## Local setup

Requirements: Node.js 24+ (native TypeScript tests), PostgreSQL, npm. Run on a trusted local machine; dev/start bind to 127.0.0.1.

1. `npm install`
2. Copy `.env.example` to `.env`, set `DATABASE_URL` to your own local PostgreSQL database and set a long random `SESSION_SECRET` for persistent sessions.
3. `npx drizzle-kit push` (the `drizzle.config.ts` file reads `DATABASE_URL` from `.env`).
4. `npm run dev` and open http://localhost:3000.
5. Create an account, project, and copy the one-time ingest key. Under Setup, upload a JSON file or configure your exporter.

Production check: `npx next typegen && npm exec tsc -- --noEmit --pretty false && npm run lint && npm test && npm run build`. The platform preview uses `build_and_start`; local production server can be started with `npm run start` after a build.

## Ingest

`POST /api/ingest/otlp` accepts `Content-Type: application/json`, `Authorization: Bearer <project key>` and an OTLP `resourceSpans[]` envelope. JSON only, not protobuf. All OTLP traces start pending because an HTTP batch cannot certify a complete run; subsequent batches with the same trace ID append new spans and repeated span IDs are skipped. Finalize from the tree after the exporter has sent all batches. For raw upload, `POST /api/ingest/raw` accepts the same key or a signed-in browser session with `?projectId=...` and a body like `{"input":"task text","traceId":"unique-id","steps":[{"id":"1","name":"chat","operation":"chat","output":{"tool_calls":[{"id":"c1","function":{"name":"search","arguments":"{}"}}]}}]}`. Raw runs finalize immediately. Unknown attributes remain in the span attributes JSON. Instrument tool execution explicitly if your framework does not do so; a missing span is not proof of non-execution.

**Evidence semantics.** A failed tool span is still an observed attempt; its error outcome is reported separately, including previously stored failed tool spans. An exact tool/call-ID match may be reported while a trace is pending. If no exact match is visible, pending traces remain unresolved. Finalized traces distinguish unique name-only heuristic matches, ambiguous evidence, warnings for absent matching recorded spans, and operator suppression. Suppression never proves external execution. Ambiguous or contradictory evidence remains visible without a false missing-span assertion. Each matched declaration lists its recorded execution span IDs and the subset that failed.

Run comparisons use both runs' actual finalization states and the shared project's suppression list. If either run is pending, status is unavailable, or the comparison is truncated, alignment reports only the recorded spans in each side, not insertions or deletions as established differences; new missing-span warnings are withheld. For two finalized, untruncated runs, warnings still describe missing recorded evidence (not proof of absent real-world execution).

Caps: 1 MB and 200 spans per request; 500 spans per run; 60 ingest requests/minute per project (process-local throttle); 500 new runs/project/calendar month; 3 projects/account. Run storage remains in PostgreSQL until manually deleted; export each run as JSON before deletion. The app is not hardened for an open public multi-tenant deployment: add edge rate limiting and per-request database RLS before exposing it to untrusted traffic. In-memory login and ingest throttles are not distributed across instances.

## Tests

`npm test` runs pure classifier/diff assertions. With the app running on localhost:3000, `node tests/smoke.mjs` drives the real HTTP journeys and writes sanitized responses to the local ignored `context/http-evidence.json` (the test creates that directory). Synthetic fixtures under `tests/fixtures/` are test inputs only, not recorded vendor SDK certification and not loaded by the shipped app. No seed data is required.

## Deployment boundary

Deploy with a Node-compatible Next.js host and PostgreSQL. Set `DATABASE_URL` and a durable `SESSION_SECRET`; HTTPS is required for Secure cookies in production. No OAuth, R2, S3, cron, model or payment credentials are read. This release does not promise hosted service availability or automatic retention. Do not infer certification or production readiness. No repository-wide redistribution license is selected yet.

## Source snapshot and status

This is a standalone preview derived from the bounded Branchlight prototype, not the larger experimental hosted product. The source contains no provider traffic, external integrations, real trace data or past run logs. The bundled two run fixtures are fictional. Do not upload live secrets or confidential prompts. Run `npm test` for deterministic structural tests; the web/DB journey needs a disposable local PostgreSQL installation. Findings are about recorded spans rather than proof of execution or non-execution.
