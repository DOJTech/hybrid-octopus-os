# Hybrid Octopus OS

A human gated AI planning agent. It takes an intention, reasons through it in stages, and **never performs a real world action without an approval you recorded**. Every approval, denial and revocation is written to a tamper evident ledger.

Built by **Anurag Yadav (Founder)** and **Dolapo Oyatomi (Partner)**.

Live: https://therealhybridoctopusos.netlify.app/

## What it does today (honest list)

| Stage | Reality |
|---|---|
| Understanding, Recommendation, Consequence, Action plan, Outcome, Learning | Live calls to an open weight model (`openai/gpt-oss-120b` on Groq). Answers are generated fresh, shaped by lessons you approved earlier. |
| Approval | Recorded server side in a hash chained ledger. High risk actions need an extra confirmation. |
| Real world action | **Sending one email** (via Resend). Guarded on the server: needs a recorded approval for that exact intention, used once, valid 30 minutes, 5 emails per day, footer names the sender. |
| Everything else in the Action stage | A guided walkthrough of the plan. It touches no outside system, and the outcome stage is told so. |
| Memory | Only lessons you explicitly approve. Forget any at any time. |
| Team mode | Owner invites by email, approvers can approve team intentions. Database rules tested in an automated suite, not yet exercised by real multi account traffic. |
| Languages | English, French, Spanish, Portuguese, Hindi. |
| Your data | "My data" button: download everything, delete the account and all data, or sign out of all devices. |
| Command Center | Live numbers from your own records: approvals, rejections, risk mix, 14 day activity, AI calls left today, emails sent, ledger health. |
| Always on integrity badge | Top bar re-checks your whole ledger chain in the browser after every change and turns red if any entry was altered. |
| Case files | Every past intention with its full record. Replay the reasoning and approvals, export as JSON or PDF. |
| Command palette | Ctrl+K (Cmd+K on Mac): jump anywhere, switch language, export, verify, sign out. |
| Voice input | "Speak" button where the browser supports it. The browser sends the audio to its own speech service. |
| Safety nets | Auto sign out after 30 idle minutes (with a warning), offline banner, focus kept inside pop ups, installable as an app on phone or desktop. |

What it does **not** do: stream tokens as they are generated, act on any system other than email, or make the ledger immune to the site operator (see AUDIT_REPORT.md).

## Architecture

```
Browser (public/)  ->  Netlify Functions (netlify/functions/)  ->  Supabase (Postgres + Auth, RLS)
 static, no inline JS      verify sign in on every call             rate limit, ledger, email gate
 self hosted libs/fonts    Groq (model), Resend (email)
```

Security model in one paragraph: the browser holds only the public anon key. Every table has row level security. Anything that must be trusted (ledger writes, the rate limit, the email gate, account deletion) happens in a function with the service role key, which never reaches the browser. A strict Content Security Policy allows scripts only from this site.

## Files

- `public/` site: `index.html`, `app.js`, `bg.js` (animated background), `app.css`, `vendor/` (supabase-js, jsPDF), `fonts/`, `privacy.html`, `terms.html`
- `netlify/functions/`
  - `_common.js` auth, rate limit, model call with timeout and retry, validation, prompt fencing, safe errors
  - `_ledger.js` hash chain core and ownership checks
  - `understand`, `recommend`, `consequence`, `execute`, `outcome`, `learn` the six reasoning stages
  - `ledger` permission ledger writes
  - `send-email` the approval gated real action
  - `account` data export and account deletion
  - `health` uptime probe (`/health`, `/health?deep=1`)
- `supabase/` SQL, run in this order: `schema.sql`, `rate_limit.sql`, `ledger_hash.sql`, `team_mode.sql`, **`hardening.sql`** (safe to re-run)
- `tests/` backend suite (`npm install && npm test`) and database policy suite (`npm run test:sql`)
- `public/features.js` Command Center, case files, palette, voice, idle sign out; `public/sw.js` and `manifest.webmanifest` make it installable
- `AUDIT_REPORT.md` what was found, fixed, and what still needs people

## Environment variables (Netlify)

| Name | Needed for |
|---|---|
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | all functions (server only, never in the browser) |
| `GROQ_API_KEY` | the six reasoning stages |
| `RESEND_API_KEY` | sending email |
| `RESEND_FROM` (optional) | sender, e.g. `Hybrid Octopus OS <hello@yourdomain.com>` once the domain is verified |

Resend note: until you verify a sending domain, Resend only delivers to the email of the Resend account owner.

## Deploy

1. Supabase, SQL editor: run `supabase/hardening.sql`.
2. Upload the CONTENTS of this folder to the GitHub repo (main). Netlify deploys automatically.
3. Open `/health?deep=1` on the site: expect `{"ok":true,"database":true}`.
4. Sign in, run an intention end to end, open "My data" and "Permission ledger → Verify integrity".

## Feedback and security reports

hybridoctopusos@gmail.com
