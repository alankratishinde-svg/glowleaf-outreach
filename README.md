# Glowleaf creator outreach

Upload an Excel creator roster. Glowleaf emails each invited creator their standard fee, reads replies, negotiates inside each approved ceiling, escalates terms outside the brief to the manager, and sends the manager one plain-text summary once every invitation is settled.

Stack: Next.js 15 (TypeScript) on Vercel · Neon Postgres (`postgres` driver) + GitHub Actions scheduled worker · Resend (send + receive) · Gemini via OpenRouter, Google providers only (validated server-side; deterministic rules decide).

## Public interfaces

| Interface | Contract |
| --- | --- |
| `GET /` | Labelled native file input "Creator roster (.xlsx)"; template link; sample campaign button. Uses the endpoint below. |
| `POST /api/campaigns` | `multipart/form-data`, field `file` (.xlsx). Optional field `mode=sample` (captured mail, nothing sent). |
| → `201` | `{ "ok": true, "run_id": "<uuid>", "status_url": "https://…/runs/<unguessable token>", "duplicate": false, "invites": 8 }` |
| → `200` | Same body with `"duplicate": true` when the identical file was posted in the last 10 minutes (no second opening offers). |
| → `422` | `{ "ok": false, "errors": [{ "sheet", "row", "column", "problem", "fix" }], "notified": "<manager email or null>" }`. Zero creator emails for the whole batch. |
| `GET /api/runs/<token>` | JSON state of one run (private, unguessable link). |
| `POST /api/resend/webhook` | Resend events, Svix-signed. `email.received`, `email.delivered`, `email.bounced`, `email.failed`. |
| `POST /api/worker` | `Authorization: Bearer $WORKER_SECRET`. Called every 5 minutes by `.github/workflows/worker.yml` (and inline after every upload and reply). |

Upload programmatically:

```bash
curl -F "file=@roster.xlsx" https://YOUR-APP.vercel.app/api/campaigns
```

## Policy (deterministic code in `lib/policy.ts`)

| Situation | Outcome |
| --- | --- |
| Clear yes, no fee named | Binds to the single outstanding offer → CONFIRMED |
| Explicit commitment at a fee ≤ ceiling | CONFIRMED at that fee |
| Price enquiry ≤ ceiling ("Could you do 12k?") | Offer that fee, ask for assent; nothing committed yet |
| Ask above ceiling, first time | One counter at the ceiling; a second above-ceiling ask → polite decline, DECLINED |
| Exclusivity, paid-ad usage, GST/tax, foreign currency, other material term not in the brief | Separate `[INV-x] ESCALATION [INV-x]` email, ESCALATED, zero committed |
| Unclear | One clarification; still unclear → DECLINED |
| Silence | One reminder at +45 min; NO_RESPONSE at +110 min |
| Replied but never assented by cutoff | DECLINED, reason "agreement outstanding at cutoff" |
| No / opt-out | DECLINED; opt-out suppresses all later creator email for that address (live runs: brand-wide; sample runs: that run only), rechecked at dispatch |

The model only extracts `intent`, `amount`, `conditions`, `evidence`. Its amount must appear in the reply text, and a regex condition scan is a floor it cannot remove. A model outage leaves the reply queued for retry; it is never read as a decline.

## Decisions and provisional conventions

| Topic | Decision |
| --- | --- |
| Multi-invite summary subject | **Provisional:** `[<first invite in workbook order>] Creator outreach summary` (`summarySubject` in `lib/policy.ts`, tested). |
| Scheduler | GitHub Actions runs the worker every 5 minutes; scheduled runs can start late, so real reminder and cutoff times can trail targets by a few minutes. Uploads and replies also process inline. |
| Timing | No gap is given in the workbook. Reminder +45 min, cutoff +110 min from upload (`REMINDER_MINUTES`, `CLOSE_MINUTES`). Sample runs: 2 / 4 min plus "skip" buttons. |
| Money | Whole rupees as integers. UI shows `₹14,000`; email and report rows show `14000`. |
| Multiple managers / campaigns in one file | Extension: grouped by campaign + manager_email, each manager gets only their rows. |
| Validation notice | Emailed only when exactly one manager address is resolvable; otherwise shown to the uploader only. |
| Repeat upload | Identical file within 10 minutes returns the existing run. A changed file is a fresh run. |
| Brief coverage | A term counts as covered only if the deliverables text names it; "organic" never implies paid-ad rights. |

## Setup

1. `npm install`
2. Create a Neon (or any Postgres 15+) database; `DATABASE_URL=... node scripts/migrate.mjs`.
3. Copy `.env.example` → `.env.local` (or Vercel env) and fill values. `npm run preflight` lists missing names only.
4. Resend: verify a sending domain (`RESEND_FROM_EMAIL`), enable receiving (`RESEND_INBOUND_DOMAIN`), add a webhook to `/api/resend/webhook` for received/delivered/bounced/failed events, copy its signing secret.
5. Deploy, then set repo secret `WORKER_SECRET` for the worker workflow.

## Tests

```bash
npm test          # workbook intake + policy + fixed acceptance case + invariants
npm run typecheck
npm run build
node scripts/acceptance.mjs https://YOUR-APP.vercel.app   # fixed acceptance case via the public API (sample mode)
```

## Rubric → evidence

Status is recorded honestly; "blocked" means a credential or step outside the code is still missing.

| Criterion | Evidence | Status |
| --- | --- | --- |
| Link opens | https://glowleaf-outreach-one.vercel.app returns 200 signed out; upload form and sample run work | pass |
| New case tests | Live round trip on production 2026-11-30: real offer → creator replied "Could you do 12k more?" → counter at 12000 delivered → "Yes" → CONFIRMED 12000 → `[INV-001] Creator outreach summary` delivered. Found and fixed 3 live bugs (svix verify return, signature phone number read as fee, control character in idempotency header). | partial: works for the Resend account inbox; arbitrary grader inboxes blocked until a sending domain is verified |
| Expected outputs | `tests/policy.test.ts` and `scripts/acceptance.mjs` (HTTP, real Neon DB, captured mail): exact 8 rows, both subjects, 36000 committed, concurrent replay unchanged | pass (local build + Neon, 2026-11-28) |
| Exceptions | `tests/workbook.test.ts` field-level errors; boundary and compound-reply tests | pass (local) |
| Own-voice demo | Student-recorded | student |
| Public GitHub | This repository | pass |
| Vercel | Production auto-deploys from `main` via the Vercel Git integration | pass |
