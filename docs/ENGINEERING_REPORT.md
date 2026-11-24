# Engineering report (v9.5, 24 November 2026)

Written by the builder's assistant. Internal. Not an independent audit.

## Defects found and fixed
| # | Defect | Root cause | Fix | Regression test |
|---|--------|-----------|-----|-----------------|
| 1 | Security demo said "not installed" on production | `tool_runs.approval_id` was bigint in the live database, approvals are uuid. Earlier tests used integer ids and a type-blind fake, so they could not see it | `hardening.sql` drops and recreates the table if the column is not uuid, and ends with an install check | `tests/sql.test.mjs` (uuid ids, duplicate refused, repair of a bigint table, install check) |
| 2 | An incomplete or empty AI answer was shown as a success: raw code error text in the status line and a Confirm button over blank fields | The page rendered the answer before validating it | `understandingProblem()` checks the answer first; failure shows a plain message and Retry, Confirm stays hidden | `tests/e2e/failure.mjs` |
| 3 | Pressing Retry twice quickly sent two AI requests | No in-flight guard | `understandingBusy` guard | `tests/e2e/failure.mjs` (exactly one more request) |
| 2b | Stage 2 showed "done" ticks and rotating messages such as "Stress-testing it for what could go wrong" on a timer, before any work had finished | Decorative animation presented as progress | Stage 2 now shows the selected capabilities, then one line per real request (recommendation, consequence preview), marked done only when the response arrives | `tests/e2e/failure-stages.mjs` |
| 2c | If the outcome step failed, the app still asked for a lesson, and "Approve this learning" could save the failure message into permanent memory | Learning ran and offered approval regardless of failure | No lesson is requested after a failed outcome; approval is hidden and refused in code on any failed lesson; a Retry button is shown | `tests/e2e/failure-stages.mjs` |
| 2d | Stage 6 was headed "Executing the approved plan" although it is a walkthrough that touches nothing outside the app | Misleading wording | Now "Walking through the approved plan", saying real actions run only after their own approval | wording check |
| 2e | Retry on stages 2, 7 and 8 could send duplicate requests; a retry also re-asked for a recommendation that had already succeeded | No in-flight guards | Guards added; finished steps are kept on retry | `tests/e2e/failure-stages.mjs` |
| 4 | Proof page named the roles the wrong way round | Old wording | Now "Partner and Builder" everywhere | manual check |
| 5 | Phone layout overflowed with the desktop nav at 768 px | Breakpoint too low | Bottom bar up to 900 px | `tests/e2e/buttons.mjs`, scroll-width checks |
| 6 | Report modal crashed when `dataUsed` was missing | No guard | Guarded | `tests/e2e/v7.mjs` |
| 7 | Accessibility violations (contrast, labels, menu roles) | Several | Fixed | axe sweep: zero violations on every page and main dialog |

## Failure scenarios tested (stages 1 to 8, in a real browser against server stand-ins)
Server error 500, rate limit 429, provider down 503, expired sign-in 401, empty answer, network drop, double Retry. For each: the page never claims success, shows a plain message, is not stuck loading, offers Retry, keeps the typed text, and recovers when the server recovers. 44 checks pass.
Stages 2 to 8: recommendation, consequence, execution, outcome and learning each fail in turn (32 checks): honest message, no success claim, no way to continue or approve over a failure, one request per Retry, recovery.
Server-side expiry, replay, wrong owner, wrong wording, revoked approval and duplicate execution are covered by the backend and database tests listed below.

## Test results at release
| Suite | Result |
|-------|--------|
| Backend (node:test) | 67 pass, 0 fail |
| Local function runner (`test:live-local`) | 43 pass |
| Database SQL tests (PGlite) | 95 pass |
| Security gates | 16 pass |
| Browser: v7 | 72 pass |
| Browser: failure scenarios, stage 1 | 44 pass |
| Browser: failure scenarios, stages 2 to 8 | 32 pass |
| Browser: presentation mode | 10 pass |
| Browser: evidence pack | passes in Chromium |
| Browser: script injection | 2 pass |
| Browser: button sweep | 70 clicks, 0 page errors |
| Accessibility sweep (axe) | no violations |
| Evidence pack verifier | passes, detects tampering |
| Background contrast | about 99 percent of pixels give 4.8:1 or better for secondary text |
A stale debug script (`dbg.mjs`) fails two checks because it stops before the audit-record button that the v9 flow requires. Presentation-mode tests cover the full flow. Not a product defect.

## Simulated versus genuine
All tests above ran against stand-ins (a fake database, stub servers) or a local database engine, in Chromium. None ran against the production site, Groq, Supabase, Netlify or Resend.

## Not done, and why
- **Production verification with real keys**: needs your keys. Script ready: `scripts/live-check.mjs`.
- **Preview deploy then promote**: needs your Netlify. Do it with a branch deploy before merging to main.
- **Independent penetration test**: needs an outside party.
- **Anurag's older function files** (approve, audit, decide, didit-*, forget-memory, _lib): not supplied, so not reviewed.
- **Other browsers and real phones**: this workspace can only run Chromium (the Firefox and WebKit downloads are blocked here). A CI job now runs the browser tests in Chromium, Firefox and WebKit on every push; it has not run yet. Real phones still need a hand check (docs/DEVICE_CHECKLIST.md).
- **Server logs**: reviewed only through test output.

## Release status
Not released by me. Ready to upload to GitHub and preview. Not 100 percent complete against the directive.

## Preview-first release procedure (needs your Netlify)
1. In GitHub create a branch `preview`, upload the zip contents there.
2. Netlify builds a branch deploy at `https://preview--hybridoctopusgb.netlify.app` (Site settings, Build and deploy, Branches: turn on branch deploys). Production is untouched.
3. Run `docs/DEVICE_CHECKLIST.md` and `node scripts/live-check.mjs https://preview--hybridoctopusgb.netlify.app` with your keys set.
4. Only if both pass, merge `preview` into `main`. Rollback: in Netlify, Deploys, open the previous published deploy, Publish deploy.
