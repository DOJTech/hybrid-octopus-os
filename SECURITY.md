# Security policy — Hybrid Octopus OS

Founder - Anurag Yadav · Partner and Builder - Dolapo Oyatomi

## Reporting a vulnerability
Email **hybridoctopusos@gmail.com** with "Security report" in the subject. Please include steps to reproduce and do not access other people's data. We acknowledge good-faith reports and will tell you when it is fixed. There is no paid bounty at this time. Machine-readable contact: `/.well-known/security.txt`.

## What the system does (verifiable in this repository)
| Control | Where |
|---|---|
| Every function authenticated, size-capped, rate-limited, safe errors | `netlify/functions/_common.js` (`api()`) |
| One server-side permission verifier: scoped, 30-minute, single-use, revocable approvals | `netlify/functions/_permissions.js` |
| Tamper-evident ledger (SHA-256 chain), written only by the server | `_ledger.js`, `supabase/hardening.sql` |
| Row-level security on every table; server-written tables deny client writes | `supabase/hardening.sql` (tested in `tests/sql.test.mjs`) |
| SSRF-safe page reader: https only, no private/loopback/link-local/metadata addresses, no IP literals, redirects re-checked, connection pinned to the checked address, size/time limits | `netlify/functions/_fetch.js` |
| Prompt-injection fencing; real actions need human approval regardless of model output | `_common.js` (`fence`, system prompt), `_permissions.js` |
| Content-Security-Policy, HSTS, frame denial, nosniff, strict referrer | `netlify.toml` |
| Data rights: export and permanent erase | `netlify/functions/account.js` |

## Automated gates
`npm run check` runs backend tests, database-policy tests (real Postgres engine), and `scripts/security-check.js` (secret scan, dangerous constructs, wrapper and verifier coverage, header and RLS checks). `npm run audit` checks dependencies. `.github/workflows/ci.yml` runs all of these on every push.

## Known limits (stated plainly)
- No independent penetration test has been performed.
- Tests use an in-memory database and mocked models; production must also be checked live (see `docs/QA_MATRIX.md`).
- Text sent to the AI provider leaves our systems for that provider.
- Anonymous workspaces are bound to one browser until an email is added.
- Function files written earlier by the founder have not been audited to this standard.
- No claim of absolute security is made anywhere. Treat these controls as defence in depth, not proof.

## Operator checklist before inviting real users
1. Run `supabase/hardening.sql` (all sections) in Supabase.
2. Set env vars in Netlify: `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `GROQ_API_KEY`, `RESEND_API_KEY` (optional), `HOS_ADMIN_TOKEN` (optional, for diagnostics), `HOS_IP_SALT` (change the default).
3. Never commit `.env` files. Rotate any key that was ever pasted in chat or committed.
4. Enable GitHub secret scanning and Dependabot on the repository.
5. Schedule the purge: enable `pg_cron` and run the commented `cron.schedule` line in `hardening.sql`.
6. Commission an outside security review before large-scale launch.
