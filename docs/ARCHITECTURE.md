# Technical architecture (build 9.7)

## Shape
A static web app, a set of serverless functions and a database. No server of our own to maintain.

    Browser (public/*.html, app.js, features.js, v7.js, memory2.js, secops.js)
       |  signed-in session token (Supabase anonymous or email)         |  reads own rows through row-level security
       v                                                                 v
    Netlify Functions (netlify/functions/*.js, wrapped by api() in _common.js)  --->  Supabase Postgres (RLS on every table)
       |  validates the session, rate limits, enforces approvals
       +--> Groq models through the router (_models.js)      +--> Resend email      +--> pages you supply (_fetch.js, SSRF safe)

## The eight stages
Intention, Understanding (`understand.js`), Orchestration (capability choice, `capabilities.js`), Recommendation (`recommend.js`, `compare.js`),
Consequence preview (`consequence.js`), Human approval (`permissions.js`, `ledger.js`), Action (`execute.js`, `send-email.js`, `share-case.js`, `research.js`, `secops.js`),
Outcome (`outcome.js`, status computed by code), Learning (`learn.js`, `memory-check.js`, `_memory.js`).

## Trust Kernel
`_permissions.js verifyApproval`: an approval is accepted only if it is granted, owned by the caller, for the same case, in the right scope and wording,
under 30 minutes old, not revoked, and unused. Single use is enforced by unique keys in the database. Recommendations never approve themselves.

## Ledger
Each approval, denial or revocation is a row whose SHA-256 covers its content and the previous row's fingerprint. `ledger.js` writes, `metrics.js` and the
Proof page re-compute the chain, and the evidence pack re-checks it offline. Changing or removing a middle row breaks every later link.

## Model orchestration
`_models.js` holds the registry (models, tiers, where they run), routes each task by the capability it needs, tries healthy models first, records every attempt
and failure, demotes models that keep failing, and never removes one. The route used is shown on every answer. Sensitive text goes only to providers listed in the Trust modal.

## Data
Tables: intentions (cases), permission_ledger, memory_items, goals, tool_runs, email_dispatches, case_shares, intention_events, security_events,
sandbox_controls, teams, team_members, api_usage, ip_usage, model_stats. All have row-level security; server-only tables have no client write policy.
`supabase/hardening.sql` is safe to re-run and ends with an install check where every row must be true.

## Where data goes
Your goal and the memory items that match it go to the Groq model provider. An email's recipient, subject and body go to Resend. Pages you supply are fetched
by the server. Everything else stays in your Supabase project. Network addresses are stored only as salted hashes.
