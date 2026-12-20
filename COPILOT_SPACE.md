# Copilot Space for Hybrid Octopus OS
1. Create a Space and add this repository (server.js, public/index.html, test.js, README.md, .github/copilot-instructions.md) as context.
2. Paste the text of .github/copilot-instructions.md into the Space instructions.
3. Run the prompts below in order. Run `node test.js` after each one and commit only when it passes.

**P1 Other AI vendors.** In server.js, refactor llm() into a provider interface with adapters for Anthropic (existing), OpenAI and Google, chosen per role by env vars (OCTO_PROVIDER_REASONING etc.). Keep the fallback and the trace. Add tests with a fake provider. In the Proof tab, show a vendor as working only if its key is set.

**P2 Postgres (P2 on SQLite is done).** Add a storage adapter so the app can run on Postgres for several instances: same tables, the ledger append-only via a trigger that blocks UPDATE and DELETE, a migration from the SQLite file, and OCTO_DATA_KEY encryption kept. Move sessions and rate limits to the database.

**P3 Passwords or single sign-on (cookie sessions are done).** Add passwords with MFA or Google/Microsoft sign-in, short-lived invite links instead of long-lived access keys, and per-user rate limits. Keep instant revocation.

**P4 End-to-end tests.** Add Playwright tests for: plan, clarify, approve, read pages, verify quotes, share link, PDF download, two-person approval, viewer read-only, revoke, language switch, offline reading. Add a GitHub Actions workflow that runs node test.js and Playwright on every pull request.

**P5 Evaluation.** Add an evals/ folder with 30 sample goals and expected properties (risk level, missing information found, option count). Add `node evals/run.js` that scores the planner and compares models per role, and show the score in the Proof tab.

**P6 Accessibility and speed.** Audit public/index.html for WCAG 2.2 AA (focus order, contrast, aria-live errors, keyboard-only use). Add a Lighthouse CI check with a performance budget. Keep animations off for prefers-reduced-motion.

**P7 Deployment.** Add a deploy workflow for a host with a persistent volume: HTTPS only, HSTS, a backup job for the data volume, structured logs without personal data, and a /healthz monitor.

**P8 Refactor into modules.** server.js is one dense file. Split it into modules (storage, auth, ai, alerts, routes), keep every test in test.js passing unchanged, format with Prettier, and add comments explaining the safety rules (approval gate, risk floor, ledger).
