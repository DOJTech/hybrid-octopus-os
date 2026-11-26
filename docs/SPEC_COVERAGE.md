# Coverage of Anurag's two specifications

Status words: **Real** = runs on real servers, real database, real model calls. **Simulated (labelled)** = the input is
simulated and says so on screen; everything after it is real. **Not built** = not in this version.
"Tested" means tested against stand-ins in this repository; production confirmation comes from `docs/LIVE_VERIFICATION.md`.

| Requirement | Status | Where | Test |
|---|---|---|---|
| Intention, then Understanding, Orchestration, Execution, Verification pipeline | Real | `app.js`, `understand/recommend/execute/outcome.js` | backend, browser A flow |
| Understanding Engine: understood, already known, unknown, questions, assumptions, tasks, next steps | Real (live model; no templated fallback) | `understand.js`, `index.html` stage 1 | v7.test, browser A |
| User can correct the AI's understanding before anything proceeds | Real | stage 1 editable fields, answers box; security demo correction box | browser A, secops tests |
| Show which model or tool was used and why | Real | route record on every answer, run report | backend router tests |
| Trust Kernel: scoped permissions | Real | `_permissions.js` (email, share, research, secops) | v7.test |
| Human approval recorded, server-enforced | Real | `verifyApproval` in every acting function; security gate checks it | v7.test, `npm run security` |
| Access history and revocation | Real | `permissions.js` list and revoke, Trust modal, ledger | v7.test, browser E |
| Clear explanation of data used | Real (new in v9.2) | Trust modal "What each permission uses"; run report "Data used in this case" built from server records | v7.test |
| Tamper-evident ledger, verifiable by anyone | Real | SHA-256 chain, `metrics.js`, Proof page | backend, SQL |
| Living Memory: goals, projects, notes, preferences, decisions, with source, edit, delete | Real | Memory modal, `goals` table | browser, SQL |
| Memory export | Real | CSV and PDF from Trust modal, full JSON from More, My data | backend (account) |
| Memory hygiene (outdated, duplicate, conflicting) | Real (rule-based, labelled as such) | `memory-check.js` | v7.test |
| Research workflow on user-supplied pages with verified quotes | Real | `research.js`, `_fetch.js` | v7.test incl. IPv6 and redirect cases |
| Run report from server records | Real | `report.js` | v7.test |
| Investor demo: security event to approval to action to verified audit record | Event **simulated (labelled)**; AI, approval, ledger, sandbox control, verification, audit **real** | `secops.js`, `_secops.js`, `secops.js` UI | secops tests, browser E, live-check |
| Action is a real change on a real company system | **Not built.** The action changes a sandbox control record only | `_secops.js` | n/a |
| Interactive architecture diagram | Real | `architecture.html`, `arch.js` | browser F |
| Investors, Security, Architecture, Team pages; not an ordinary startup site | Real; no funding or market figures (removed at your request) | `*.html` | browser C |
| Server-side enforcement; no secrets in browser | Real | `_common.js`, security gates 1 to 16 | `npm run security` |
| Command Center | Real, live counts from your own records, no sample data | `features.js` | browser |
| Real email send and share link | Real, approval-gated, single use | `send-email.js`, `share-case.js` | backend |

## Not real, and labelled so
- The security events (names, domains, IP ranges are reserved test values).
- Nothing else is simulated. There are no sample numbers, canned model answers or placeholder results.
  If a model call fails the screen says so instead of showing filler.

## Still open
- Production run with real keys (you run `scripts/live-check.mjs`).
- Independent penetration test.
- Anurag's earlier function files (not supplied, so unaudited).
- Model answer quality beyond what code can check.

| Presentation mode (guided full-screen demo) | real UI over the real demo flow | public/secops.js, public/index.html | tests/e2e/present.mjs |
| Official octopus background, responsive, readable | real | public/ui.css, public/img/ | tests/e2e/bgcontrast.mjs |
| Homepage identity line and two paths (prototype, architecture) | real | public/index.html, public/home.js | tests/e2e/buttons.mjs |
| Evidence pack (offline-verifiable ledger file) | real | public/evidence.js | tests/e2e/evidence.mjs |
| Evidence in eight groups, assumptions and contradictions | Real | `research.js`, `v7.js` | v7.test.js, e2e/v7.mjs A8b |
| Case files: search, rename, guarded delete | Real | `features.js`, `hardening.sql` | e2e/casefiles.mjs, sql tests |
| Team: remove member, cancel invite, leave | Real | `app.js` | sql tests, e2e/team.mjs |
