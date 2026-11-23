# Hybrid Octopus OS: security and production readiness audit

Founder - Anurag Yadav. Partner and Builder - Dolapo Oyatomi. Audit date: 17 October 2026.
Scope: everything written in this release (frontend, the nine functions listed in README, SQL). **Not in scope: the functions Anurag added earlier (`approve`, `audit`, `decide`, `didit-*`, `forget-memory`, `_lib`). They could not be read during this audit. See "Needs a person" below.**

## Found and fixed

| # | Severity | Finding | Fix | Evidence |
|---|---|---|---|---|
| 1 | Critical | Sending email was gated only by a button in the browser. Any signed in user could call the function directly and send anything to anyone through the project's email account. | Server enforced approval: needs a ledger entry of "granted at Approval" for that intention, owned by the caller, under 30 minutes old, used once (database unique constraint), caller must own or approve the intention, 5 emails per day, header injection stripped, footer names the sender, reply goes to the sender. | `tests/backend.test.js` tests 7 to 10 |
| 2 | Critical | Team mode SQL crashed: `team_members` policy referenced itself ("infinite recursion detected in policy"). Reproduced on a real Postgres engine. | Rebuilt with security definer helper functions. | `supabase/hardening.sql`, SQL suite 34/34 |
| 3 | High | Any invited person could rewrite their own team role (for example to owner). | Invitees can no longer update rows. Joining goes through `claim_team_invites()`, which can only set their own user id. | SQL suite: escalation attempts return 0 rows |
| 4 | High | A user could tag their intention with someone else's team id, putting it in front of that team. | Writes require real membership. | SQL suite |
| 5 | High | Rate limit could be reset from the browser (client write policies on `api_usage`) and was not atomic. | Server only, single atomic database function. | SQL suite + test 3 |
| 6 | High | Ledger endpoint skipped the ownership check when no intention id was sent, and wrote on missing rows. | Ownership always enforced; unknown or foreign ids rejected; plain team members cannot approve, approvers can. | test 11 |
| 7 | High | "Verify integrity" compared a browser timestamp format with a server one and could report tampering when there was none. | Timestamps normalised before hashing; older unchained rows are counted and skipped instead of failing. | test 2 |
| 8 | Medium | Ledger chain could fork when two writes raced. | Unique index plus retry. | SQL suite |
| 9 | Medium | Raw provider and database error text was returned to browsers. | Generic message plus a request id; detail goes to server logs only. | test 5 |
| 10 | Medium | No input limits, no timeouts, no retry. | Size caps everywhere, 9 second model timeout with one retry on quick temporary failures, length limits in the database. | tests 4, 6 |
| 11 | Medium | User text went straight into prompts (prompt injection). | Untrusted text is fenced, the system prompt tells the model it is data, outputs are validated and clamped, and the model has no ability to act on its own. Reduces the risk; cannot remove it. | test 6 |
| 12 | Medium | No security headers; scripts loaded from three outside hosts without pinning. | Strict Content Security Policy (scripts only from this site), HSTS, frame blocking, permissions policy. Libraries and fonts are self hosted at fixed versions. Also faster to load. | Browser test: no policy violations through a full flow |
| 13 | Medium | The outcome stage could describe a clicked through walkthrough as things that "happened". | Walkthrough steps are labelled as planned, and the outcome prompt is told only "Real email sent" entries are real. | browser test |
| 14 | Medium | No way for a person to get or delete their data. | "My data": JSON export and full account deletion. | test 12 |
| 15 | Low | Double click on Approve approved twice; "Erase ledger" had no confirmation; duplicate intention rows when switching language; placeholder feedback address; setup hints shown to end users; magic link spam. | All fixed. | browser test |
| 16 | Low | No health check, no privacy page, no terms, no contact for security reports. | `/health`, `privacy.html`, `terms.html`, `.well-known/security.txt`, structured server logs. | browser test |
| 17 | Medium | CSV export could run formulas when opened in Excel (AI or user text starting with = + - @). | Such cells are neutralised. | browser test |
| 18 | Low | PDF exports printed garbage for Hindi and other non-Latin text. | Unsupported characters are replaced and the PDF says so; CSV and JSON keep full text. | browser test |
| 19 | Low | Sessions never expired on a shared computer; modals did not manage keyboard focus. | 30 minute idle sign out with warning, sign out of all devices, focus trapped and restored in pop ups. | browser test |

## New in this release (all covered by tests)

Command Center, always on ledger integrity badge, Case files with JSON and PDF export, command palette, voice input, installable app (service worker network first, never caches server calls), offline banner. Test totals: 12 backend, 34 database policy, 59 browser checks, all passing.

## Needs a person (cannot be fixed by code alone)

1. **Review Anurag's functions** (`approve`, `audit`, `decide`, `didit-*`, `forget-memory`, `_lib`). Each is a public endpoint. Check each verifies the sign in token, validates input, and does not return raw errors. The new `_common.js` keeps every export the old one had, so imports should still resolve, but errors from the model call are now `ApiError`s with safe messages; confirm nothing there depends on the old error text. If any Didit table references `auth.users` without `on delete cascade`, account deletion will fail for those users until it does.
2. **Supabase Auth settings**: the built in email sender is heavily rate limited, so real users will hit walls. Connect custom SMTP (Resend works). Turn on CAPTCHA for sign ups, otherwise anyone can create unlimited accounts and each gets 40 model calls a day. Check Site URL and redirect URLs.
3. **Verify a sending domain in Resend**, then set `RESEND_FROM`. Until then email only reaches the account owner.
4. **Test team mode with two real accounts.** The rules pass an automated suite on a real Postgres engine, but not live traffic.
5. **Netlify function timeout** defaults to 10 seconds. Model calls are budgeted at 9. Raising it to 26 seconds (Site configuration, Functions) gives slow answers room.
6. **Legal review** of privacy and terms before paid or enterprise use, including Nigerian data protection obligations and where Groq, Supabase, Resend and Netlify process data.
7. **Monitoring**: point an uptime monitor at `/health?deep=1`; watch Netlify function logs and error rate (it showed about 7.7% before this release; compare after).
8. **Real user testing** with 5 to 10 people, watching them use it. Nothing here replaces that.

## Known limits (be upfront with investors)

- The ledger is tamper evident, not tamper proof. Anyone holding the database service key can rewrite history and recompute hashes, and a user can erase their own ledger (a data right). Anchoring a periodic hash outside the database (a public timestamp or a second system) would close the gap.
- One model provider. If Groq is down, reasoning stages fail with a clear message; there is no fallback provider yet.
- Responses are not streamed token by token.
- Only one real action exists (email). The architecture is built so new actions plug into the same approval gate; each new one needs its own review.
- Not load tested. Costs are capped per user per day, not globally.
- Voice input uses the browser's own speech service, so audio leaves the device to that vendor (Google in Chrome). It is optional and labelled.
- Prompt injection is mitigated, not solved. The blast radius is small because the model cannot act and every email is typed, reviewed and approved by a person.


## Update 21 October 2026: sign-in removed

Request: remove the sign-in screen. Done with Supabase anonymous sessions, so the security model is unchanged: every visitor is still a distinct authenticated identity and row level security, the ledger, rate limits and the email gate all still apply.

New risks created by removing sign-in, and what was done:

| Risk | Control | Evidence |
|---|---|---|
| Anyone could send email through the project's sender with no identity | Sending now requires a confirmed email on the workspace; 5 per user per day; 200 per day overall (`HOS_GLOBAL_EMAIL_CAP`) | backend tests: anonymous refused, global cap |
| Clearing browser storage gives a fresh quota of AI calls | Per network daily cap, stored as a salted hash only | backend and SQL tests |
| Unlimited junk workspaces | `hos_purge_stale_anonymous` (never under 30 days; spares active ones) and Supabase's own anonymous sign-in rate limit | SQL tests |
| Losing the browser data loses the workspace | Optional "Keep this workspace" email confirmation under My data; stated on the Privacy page | browser test |
| Teams need people to be addressable | Teams require a confirmed email | browser test |

Still open: turn on CAPTCHA in Supabase (needs a Cloudflare Turnstile key), restoring a secured workspace on a second device has no UI yet, and legal text needs review.

## Update 24 October 2026: v4
Added goals memory, relevance retrieval, model router with fallback, option comparison, capabilities screen and offline reading. Tests: 22 backend, 55 SQL, 17 browser checks for the new screens. Not tested against live Groq, Supabase or Resend. Fast models may give weaker JSON than deep ones; bad answers fall through to the next model. Netlify's function timeout bounds the model budget (default 9s). Founder's own functions remain unaudited.

## Update 24 October 2026: v5
Added ledger receipts, model health with adaptive ordering, share-a-case (second guarded action), and an evaluation script. Tests: 36 backend, 73 SQL, 22 browser checks for the new screens plus earlier suites. Share links are the first feature that publishes content on our domain; mitigations: verified email, own approval, 5 link cap, frozen allow-listed fields, 7 day expiry, revoke, noindex, no-referrer, hash-only storage. Residual risk: anyone with a link can forward it until it expires or is revoked; a verified user could publish misleading text under our domain (their own question and model output). Not run against live services. The evaluation script has never been run with real keys.

## Update 7 November 2026: v6
Added the public proof page and the operator self-check. Tests: 39 backend, 76 SQL, 8 browser checks for the proof page, plus earlier suites. The proof endpoint is public by design and returns counts only; it is rate limited and cached. It deliberately reports a broken ledger rather than hiding it. diagnose is invisible without a secret token and returns yes/no only. Not run live.

## v7 addendum
Added a central permission verifier (approvals can no longer be spent on a different kind of action or after revocation), a network-safe page reader, server-written events, and automated security gates. Tests: 54 backend, 84 database-policy, 15 static security checks, 55 browser checks. All run against simulated services; nothing was run against live Groq, Supabase or Resend. Not done: independent penetration test; audit of the founder's earlier function files; model-output quality evaluation with real keys.

## v8 addendum
Added the security-response journey and interactive architecture map. Tests: 60 backend, 90 database-policy, 16 static security checks, 66 browser checks. Simulated services only; no live run. Fixed during this pass: public proof page falsely reported tampering because database timestamps were not normalised before hashing.


## v8.1 addendum
Added live-check script (verified against the real handlers locally: 43/43), model quality eval, function scanner, internal security review (two web-reader weaknesses fixed) and an XSS injection test. Production use of real keys is still unverified until the owner runs `docs/LIVE_VERIFICATION.md`.
