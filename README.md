# Hybrid Octopus OS
AI recommends. You decide. Nothing happens without a recorded human approval.

Run: `node server.js`, open http://localhost:3000 (Node 18+, no dependencies). Test: `node test.js`.

## What works
Eight-stage flow (intention, understanding, orchestration, decision, approval, action, verification, learning). Understanding finds missing information and constraints and recommends the next step. Decision support lists options, consequences, risks, alternatives and what to verify. Approval gate enforced by the server, with two-person approval for high-risk plans in a team. Reads up to 3 https pages (SSRF-safe, SHA-256 fingerprints, quotes checked in code) with an evidence score. Hash-chained ledger. Email via Resend after approval. PDF export. Read-only 24-hour share links. Memory you control. Erase-all. Languages: English, French, Spanish, Portuguese (interface labels). Offline reading of cached cases. Investor Proof Mode and a built-in investor demo (simulated alert, real verification).

## Settings (environment variables)
Put them in a `.env` file next to server.js (see .env.example), or in your host's Environment settings, or `docker run --env-file .env`. Never commit .env.
- ANTHROPIC_API_KEY: live AI. OCTO_MODEL_REASONING / _LANGUAGE / _CODING / _VISION / _FALLBACK pick models per role (Anthropic only today).
- OCTO_DATA_KEY: encrypts stored data (AES-256-GCM). Lose it and the data is unrecoverable.
- RESEND_API_KEY and MAIL_FROM: real email. Free plan is 100 emails/day; a verified domain is needed to email other people.
- PORT, DB_PATH (put it on a persistent disk, for example /data/octopus.sqlite).
- COOKIE_SECURE=1 and TRUST_PROXY=1 when served over HTTPS behind a proxy.
Check live services: Proof tab, "Run service checks" (owner only).

## Storage and sign-in
SQLite (node:sqlite, Node 22.13+). The database refuses edits and deletes on ledger rows, so "Erase all data" removes cases, memory and members but keeps the ledger as the audit record (it holds ids, web addresses and recipients, not message text). An old data/db.json is imported once. Sign in with an access key; the browser then holds only an HttpOnly cookie session (12 hours) with CSRF checks. Scripts can still send the key in an x-key header.

## Production notes
`docker build -t octopus . && docker run -p 3000:3000 -v octo:/app/data --env-file .env octopus`. Serve only over HTTPS. Run one instance only (SQLite file). Next: COPILOT_SPACE.md (Postgres for several instances, passwords or single sign-on, more AI vendors).
