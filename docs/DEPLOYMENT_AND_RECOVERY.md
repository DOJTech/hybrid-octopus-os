# Deployment and recovery

## Deploy
1. Supabase: SQL Editor, paste `supabase/schema.sql` once (new project), then `supabase/hardening.sql`. Every row of the last result must be true.
2. Netlify environment variables: see the list in `README.md` (SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, GROQ_API_KEY; RESEND_API_KEY and RESEND_FROM for email; HOS_IP_SALT and HOS_ADMIN_TOKEN recommended).
3. Upload the zip contents (not the zip) to the GitHub repo. Netlify builds with publish directory `public` and functions `netlify/functions`.
4. Preview first: push to a branch `preview`, check `https://preview--<site>.netlify.app` with `docs/DEVICE_CHECKLIST.md` and `scripts/live-check.mjs`, then merge to `main`.
5. Confirm the footer reads the expected build and the Proof page verifies the chain.

## Rollback
Netlify, Deploys, open the last good deploy, Publish deploy. Takes seconds and does not touch the database.

## Backup and recovery
- Code: every version is in GitHub; the zip is a full copy.
- Database: use Supabase's backups for your plan. Free projects do not include point-in-time recovery, so export before risky changes: More, My data, Export everything, per user, or run `pg_dump` from your Supabase connection string.
- Restore: run `schema.sql` and `hardening.sql` on the new project, restore the dump, update the three Netlify variables, redeploy.
- Secrets: if a key leaks, rotate it in Groq, Resend or Supabase, update Netlify, redeploy.
- Ledger after a restore: run Verify integrity in the Trust Kernel. A restored row set that is complete and unedited verifies.

## Monitoring
`health` and `capabilities` functions report status; `diagnose` (with HOS_ADMIN_TOKEN) lists missing settings and tables; model health and failures show in the Command Center; Netlify function logs hold server errors.
