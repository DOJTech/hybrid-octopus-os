# Hybrid Octopus OS
AI recommends. You decide. Nothing happens without a recorded human approval.

## Quick start (about 5 minutes)
1. Install **Node.js 22.13 or newer** (the LTS download at https://nodejs.org). Check with `node -v`.
2. Unzip the project, open a terminal (Command Prompt on Windows) in the folder.
3. Run `node server.js`, then open http://localhost:3000. Keep the terminal window open while you use the app.
4. Optional checks: `node test.js` (all tests) and `npm run eval` (planner score).

No `npm install` is needed: the app has no dependencies. It works with no keys at all, using a free built-in planner.

## If localhost shows an error
- **"This site can't be reached"**: the server is not running. Run `node server.js` again and read the message it prints.
- **"needs Node 22.13 or newer"** (or an error about `node:sqlite`): your Node is too old. Install the current LTS from nodejs.org and open a new terminal.
- **"address already in use"**: another program uses port 3000. Run on another port: `PORT=3001 node server.js` (Mac/Linux) or `set PORT=3001&& node server.js` (Windows), then open http://localhost:3001.
- **Old page or odd behaviour after an update**: hard refresh with Ctrl+Shift+R.
- **"Data file is encrypted"**: set the same `OCTO_DATA_KEY` you used before.

## What works
Eight-stage flow (intention, understanding, orchestration, decision, approval, action, verification, learning). Understanding finds missing information and constraints. Decision support lists options, consequences, risks and alternatives. Server-enforced approval gate, with two-person approval for high-risk plans in a team. Reads up to 3 https pages (SSRF-safe, SHA-256 fingerprints, quotes checked in code, evidence score). Hash-chained ledger in a database that refuses edits. Roles (owner, approver, viewer), instant revocation, cookie sessions. Email after approval. PDF export, backups, share links, memory you control, auto-delete of old cases. Languages: English, French, Spanish, Portuguese (interface labels). Offline reading of cached cases. Proof tab and investor demo (simulated alert, real verification).

## Added after an outside review (six tests)
1. **Orchestration:** each goal is routed to a model by its kind (code, risky or complex, simple) and the route and reason are shown on the case.
2. **Memory:** notes and cases can carry a project name. Recall searches what was stored and shows it exactly as saved; it never generates text.
3. **Human approval:** unchanged and enforced by the server.
4. **Execution and verification:** after reading sources you can re-check them later; email shows "accepted by the provider; delivery not confirmed".
5. **Reality ledger:** each case shows request, recommendation, approval, action, verification and outcome in order with hash fingerprints and a chain check. It is also in the PDF.
6. **Offline continuity:** cached cases can be read offline. New goals and notes made offline are saved on the device and sent when you reconnect, with replay protection so nothing is duplicated. Approvals and actions are deliberately not allowed offline.
The Proof tab also shows measured operational numbers for the running server. Security audit, load testing and independent review are not done.

## Phones, tablets and desktops
The page adapts to any screen: a bottom tab bar and larger touch targets on phones, a wider layout on large screens, safe areas for notches, no hover effects on touch. To install it like an app: Android and desktop Chrome or Edge show an **Install app** button; on iPhone and iPad use Share, then Add to Home Screen. Test any device with Chrome: press F12, then the device icon (Ctrl+Shift+M).

## Production hardening
Two-step login (Team tab), automatic backups, key rotation (`rotate-key.js`), startup warnings for risky settings, gzip and caching, `/readyz`, CI tests on every push (.github/workflows/ci.yml). See SECURITY.md and RUNBOOK.md.

## Check that everything works on your server
Open the Proof tab and click **Run full self-test** (owner). It runs the key functions for real on your server (plan, evidence, a real web page, blocked private addresses, email key, alert formats, PDF, ledger, backup, encryption, settings) and shows PASS or FAIL with the exact reason for each.

## Live AI (optional)
- **Free:** set `OCTO_AI_PROVIDER=openai`, `OCTO_AI_API_KEY`, `OCTO_AI_BASE_URL`, `OCTO_AI_MODEL` for Groq, Google Gemini, OpenRouter or Ollama. See DEPLOY.md.
- **Paid:** set `ANTHROPIC_API_KEY`.
Then open the Proof tab and click "Run service checks".

## Email (optional)
No domain: `BREVO_API_KEY` plus `MAIL_FROM=Name <you@gmail.com>` (verify the address in Brevo). With a domain: `RESEND_API_KEY` plus `MAIL_FROM`.

## Settings
Put them in a `.env` file next to server.js (copy `.env.example`), or in your host's Environment settings. Never commit `.env`. The full table of names, values and where to get each one is in **DEPLOY.md**.

## Storage and sign-in
SQLite (`node:sqlite`). "Erase all data" removes cases, memory and members but keeps the ledger as the audit record. Sign in with an access key; the browser then holds only an HttpOnly cookie session (12 hours) with CSRF checks.

## Production
See DEPLOY.md: Render (paid plan with a disk for real users; the free plan wipes data on restart), Netlify for the `site/` landing page only, Docker. Serve only over HTTPS and run one instance. Next steps are in COPILOT_SPACE.md.
