# QA matrix

"Automated" means covered by tests in this repository, which run against an in-memory database, a real Postgres engine for policies, and a stubbed browser backend. "Live check" means a person must confirm it on the production site with real keys; nothing here was run live by the build tooling.

| # | Area | Check | Automated | Live check |
|---|------|-------|-----------|-----------|
| 1 | Navigation | Every top-bar button and menu item opens its panel/page; every home-page link resolves | `tests/e2e/v7.mjs` (B) | Click through once |
| 2 | Intelligence | Understanding shows understood / known / unknown / questions / assumptions / tasks / next steps | v7.test.js, v7.mjs A1-A5 | Run a real intention; read the sections |
| 3 | Memory | Save, edit, delete, export; conflict/outdated/duplicate flags | v7.test.js, v7.mjs A11-A12, sql tests | Save two contradicting goals and press Check |
| 4 | Permissions | Approval required; wrong-scope, expired, revoked, reused approvals refused | v7.test.js, backend.test.js | Approve, revoke in Trust Kernel, retry |
| 5 | Models | Routing, fallback, health demotion | v5.test.js | Check Command Center model health after use |
| 6 | Execution | Research reads supplied pages; quotes verified; hashes shown | v7.test.js, v7.mjs A6-A8 | Use a real public https page |
| 7 | Ledger | Hash chain verifies; receipts; run report equals server rows | backend/v5/v7 tests | Verify integrity; compare report with ledger |
| 8 | Security | Secret scan, RLS on all tables, headers, wrapper coverage, SSRF cases | `npm run security`, v7.test.js, sql tests | Optional external scan |
| 9 | Responsive | No horizontal scroll at 360/768/1280 on app and four pages | v7.mjs D | Check on a real phone |
| 10 | Errors | Failed model/read leaves approval usable and records a failed event | v7.test.js | Turn off a key, observe message |
| 11 | Auth | Anonymous cannot email or share; others cannot read your case (403) | backend/v5/v7 tests | Try with two accounts |
| 12 | Security journey | Event, analysis with correction, approval bound to the action, sandbox execution, six server checks, audit record, deny path | v7.test.js (secops), v7.mjs E | Run all four scenarios on production; try reusing an approval |
| 13 | Architecture map | Every part selectable; unbuilt parts marked roadmap; Play works | v7.mjs F | Look at it on a phone |
| 14 | Data rights | Export and erase include new tables | sql purge test | Export then erase a test workspace |

Not covered: load/scale, real provider outages, email delivery to arbitrary domains, independent security review.
