# Test report (build 9.7, 26 November 2026)

**What these results are.** Every test below ran in the build workspace against stand-ins: an in-memory fake of the
database, a real Postgres engine (PGlite) for the security rules, scripted model answers, and Chromium with an in-page
fake of Supabase. **None of this ran against the live site, the real Groq models, real Supabase or real Resend.**
That live run is `docs/LIVE_VERIFICATION.md` and has not been done. "Pass" below means "behaves correctly against the stand-in".

Totals at this build (9.8): backend 86 (includes 6 output-evaluation checks), browser v98 35 checks (hub, Proof Mode, Privacy Center, decision fields), plus the earlier suites. Earlier totals: backend 79, local function runner 43, hostile-input fuzz 4,003 checks over 23 functions, database 110,
security gates 16, browser: main flow 73, failure stage 1 49, failure stages 2 to 8 34, presentation mode 10, script injection 2,
case files 12, team 8, evidence pack, button sweep 70 clicks with 0 errors, accessibility scan clean, 18 page loads with 0 problems. Failures: 0.

| # | Mandatory test | Expected behaviour | Result | Evidence (file) | Known limitation |
|---|---|---|---|---|---|
| 1 | Registration and login | Anonymous workspace starts; email sign-in link verifies an address; anonymous users cannot email or share | Pass (stand-in) | backend.test.js, v5.test.js, tests/e2e/v7.mjs | The real email link and Supabase sign-in were not exercised |
| 2 | Intention understanding | Understood, known, unknown, questions, assumptions, tasks, next steps; incomplete answers are refused | Pass | v7.test.js, e2e/failure.mjs | Answer quality depends on the real model |
| 3 | Orchestration | Capabilities chosen, one real request per line, no timed fake progress | Pass | e2e/failure-stages.mjs | |
| 4 | Model fallback | Failing model is tried after healthy ones; attempts recorded; never removed | Pass | v5.test.js | Real provider outages not simulated end to end |
| 5 | Recommendation | Evidence, risks, alternatives, confidence | Pass | v7.test.js | |
| 6 | Evidence | Eight groups: what you gave, sources with time and fingerprint, code-verified facts, AI interpretation, assumptions, contradictions, missing information, suggestions; invented quotes rejected | Pass | v7.test.js, e2e/v7.mjs A8 and A8b | Only pages you supply; no web search |
| 7 | Memory creation | Source, dates, scope, history, approval status | Pass | memory-engine.test.js, sql.test.mjs | |
| 8 | Memory correction | Old wording kept, scope chosen, history kept, conflicts shown not silently resolved | Pass | memory-engine.test.js | |
| 9 | Fresh-session retrieval | Corrected preference used for investor reports | Pass | memory-engine.test.js, memory demo | Same account only. **Cross-tool memory is not built** and is labelled so |
| 10 | Context separation | Investor-report preference NOT applied to an unrelated short summary | Pass | memory-engine.test.js | Word matching, not meaning |
| 11 | Permission approval | Server refuses without a valid approval (right scope, owner, wording, under 30 minutes, unused) | Pass | v7.test.js, backend.test.js | |
| 12 | Permission rejection | Denial is recorded; nothing runs | Pass | backend.test.js, secops tests | |
| 13 | Permission revocation | Revoked approval cannot be used | Pass | v7.test.js, e2e/v7.mjs A9 | |
| 14 | Action execution | Email, share link, research, sandbox control run once per approval | Pass | v7.test.js, backend.test.js | Email delivery to the inbox is not verifiable; the action on a company system is **not built** (sandbox only) |
| 15 | Failed execution | Approval stays usable after a failed run; failure recorded; no success claim | Pass | v7.test.js, e2e/failure-stages.mjs | |
| 16 | Outcome verification | One of SUCCESSFUL, PARTIALLY SUCCESSFUL, FAILED, UNVERIFIED, computed by code | Pass | e2e/failure-stages.mjs | A walkthrough with no outside action is UNVERIFIED by design |
| 17 | Ledger verification | SHA-256 chain verifies; tampering detected; offline evidence pack | Pass | backend.test.js, sql.test.mjs, e2e/evidence.mjs | Not cryptographically signed and not independently witnessed |
| 18 | Case files | List, search, open, rename, delete (two taps), export; a case with approval records cannot be deleted | Pass | e2e/casefiles.mjs | Rename needs the latest hardening.sql (adds a title column) |
| 19 | Team permissions | Roles, invites, owner removes members and cancels invites, member can leave, outsiders blocked | Pass | sql.test.mjs, e2e/team.mjs | Tested with test accounts, not real separate logins |
| 20 | Export | Workspace export includes new tables; case JSON and PDF; evidence pack | Pass | backend.test.js, e2e | |
| 21 | Deletion | Erase removes all rows including shares | Pass | sql.test.mjs, backend.test.js | Provider-side backups follow Supabase's own retention |
| 22 | Mobile responsiveness | No sideways scroll, controls reachable, bottom bar | Pass in Chromium at phone sizes | e2e/v7.mjs, allpages check | **Not tested on real Android or iPhone; Firefox and Safari engines not run here** (CI job added) |
| 23 | Desktop responsiveness | Same at 1366 and 2560 wide | Pass in Chromium | screenshots, allpages check | |
| 24 | Error handling | Server error, rate limit, provider down, expired sign-in, empty answer, network drop, double retry, cancel | Pass | e2e/failure.mjs, failure-stages.mjs, fuzz.mjs | |
| 25 | Data isolation | Another account sees nothing; RLS on every table | Pass | sql.test.mjs, security gates | Checked on a real Postgres engine, not on your Supabase project |

## Failed tests that were then corrected
Production bug (bigint versus uuid approval id), incomplete AI answer shown as success, double Retry, fake stage-2 progress,
a failed lesson that could be saved to memory, a role mislabel on the Proof page, a select with no name in the team invite row,
and a test-script path error. See `docs/ENGINEERING_REPORT.md`.

## Not tested
Live site, real keys, real devices, Firefox and Safari, load and scale, real email delivery, outside security test.
