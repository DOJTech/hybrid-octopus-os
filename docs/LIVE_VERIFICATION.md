# Live verification: what only you can run (about 10 minutes)

The build workspace cannot reach your live site or the AI provider, so everything below was tested against
stand-ins only. These steps close that gap with your real keys. Send the output back and any failure gets fixed.

## 1. Live check of the deployed site (covers docs/QA_MATRIX.md)
Needs Node 20+ on your computer, this project folder, and your **public** Supabase URL and anon key (both already visible in the site).
Never use the service-role key here.

    SUPABASE_URL=https://YOURPROJECT.supabase.co SUPABASE_ANON_KEY=eyJ... \
    node scripts/live-check.mjs https://hybridoctopusgb.netlify.app

It checks pages, security headers, health, the public proof figures and the sign-in walls, then creates two throw-away anonymous
users and runs the whole journey on real models: understanding, security event, AI triage, approval, execution, verification, audit,
research on a public page, approval reuse and revocation, blocked internal addresses, cross-account access, then erases both users.
Run without the two variables to do only the public checks. Exit code 1 means something failed; the FAIL lines say what.
Prerequisite: `supabase/hardening.sql` (all of it, including section 12) already run.

Still by hand, once, on a phone: QA_MATRIX rows on layout, the sign-in screen, and the email delivery (needs a real inbox).

## 2. Model quality
    GROQ_API_KEY=gsk_... npm run eval:quality      # 9 checks that code can verify (grounding, injection, allowed actions, triage, honesty)
    GROQ_API_KEY=gsk_... npm run eval              # valid-JSON rate and speed per model
Writes docs/model-quality.json. Gate is 80%. Below that, send the file; prompts or the model tier get changed.
This measures what code can check. It does not measure how good or useful an answer reads; that needs human reviewers.

## 3. Anurag's function files
    node scripts/audit-function.js path/to/their/functions
Pattern scan only (missing sign-in, service key without user scoping, eval, wildcard CORS, SQL concatenation, unsigned webhooks, secrets).
For a real audit, upload approve, audit, decide, didit-*, forget-memory and _lib. Until then they are **unaudited**.

## 4. Independent security test
docs/SECURITY_REVIEW.md is an internal review by the builder, not an independent test. Before taking investment,
commission an outside penetration test. Give the tester SECURITY.md, docs/SECURITY_REVIEW.md and a test account.
