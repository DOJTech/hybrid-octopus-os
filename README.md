# Hybrid Octopus OS

A human gated AI planning agent. It takes an intention, reasons through it in stages, and **never performs a real world action without an approval you recorded**. Every approval, denial and revocation is written to a tamper evident ledger.

**Founder - Anurag Yadav**  
**Partner and Builder - Dolapo Oyatomi**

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
| Command palette | Ctrl+K (Cmd+K on Mac): jump anywhere, switch language, export, verify. |
| Voice input | "Speak" button where the browser supports it. The browser sends the audio to its own speech service. |
| Safety nets | No sign-in screen (private workspace starts by itself), offline banner, focus kept inside pop ups, installable as an app on phone or desktop. |

What it does **not** do: stream tokens as they are generated, act on any system other than email, or make the ledger immune to the site operator (see AUDIT_REPORT.md).

## Architecture

```
Browser (public/)  ->  Netlify Functions (netlify/functions/)  ->  Supabase (Postgres + Auth, RLS)
 static, no inline JS      verify the workspace token on every call             rate limit, ledger, email gate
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

1. Supabase, Authentication, Sign In / Providers: switch ON **Allow anonymous sign-ins**. Without it the app shows "not fully switched on". Strongly recommended too: Authentication, Attack Protection, enable CAPTCHA (Cloudflare Turnstile is free).
2. Supabase, SQL editor: run `supabase/hardening.sql` (safe to run again).
3. Optional Netlify variables: `HOS_IP_DAILY_LIMIT` (default 300 AI calls per network per day for anonymous workspaces), `HOS_GLOBAL_EMAIL_CAP` (default 200 emails per day in total), `HOS_IP_SALT` (any random string).
4. Upload the CONTENTS of this folder to the GitHub repo (main). Netlify deploys automatically.
5. Open `/health?deep=1` on the site: expect `{"ok":true,"database":true}`.
6. Open the site (no sign in), run an intention end to end, open "My data" and "Permission ledger → Verify integrity".

## Feedback and security reports

hybridoctopusos@gmail.com

## How identity works now

There is no login. Each browser gets a private anonymous workspace; the database still separates everyone by that identity. People can attach and confirm an email under **My data** to secure the workspace. A confirmed email is required to send real email and to use Teams. Anonymous workspaces with no activity for 90 days can be removed by `hos_purge_stale_anonymous` (schedule it with pg_cron, see the end of `supabase/hardening.sql`).

## v4: memory, model routing, decisions (24 October 2026)
- **Goals and projects** (`goals` table, run `supabase/hardening.sql` section 8): saved once, retrieved by relevance (`_memory.js`), shown on every answer with the reason each was used, with a per-run switch.
- **Model router** (`_models.js`): each stage is routed to a fast or deep model, with fallback and a visible route record. Self hosted model via `HOS_COMPAT_BASE_URL`, `HOS_COMPAT_MODEL` (+ `HOS_COMPAT_API_KEY`, `HOS_COMPAT_TIER`, `HOS_COMPAT_LABEL`); `HOS_PREFER_LOCAL=1`, `HOS_MODEL_PRIORITY`, `HOS_BUDGET_MS`.
- **Compare options** (`compare.js`): assumptions, trade offs, reversibility, confidence capped at 95, never certainty.
- **Capabilities** (`capabilities.js`): read only description of models, guarded actions and offline behaviour, shown in the Command Center.
- **Offline**: reading goals, lessons, cases and ledger works from a copy on the device. Reasoning and saving need a connection. On-device model inference is research, not shipped.

## v5: beyond the spec (24 October 2026)
- **Ledger receipts:** Save receipt (Permission ledger) downloads the newest entry's hash and the entry count. Check receipt later proves nothing before that point was removed or rewritten. The person holds the proof.
- **Live model health** (`model_stats` table, `hos_model_health`): every attempt is recorded (no text, no identity). A model failing at least half of 4+ attempts in 30 minutes is tried after healthy ones, never removed. The Command Center shows 24 hour health per model.
- **Second guarded action: share a case** (`share-case.js`, `shared.js`, `share.html`): own approval wording recorded in the ledger, one approval one link, verified email required, 5 active links, frozen summary only, expires in 7 days, revocable, secret only in the URL fragment and stored as a hash, public reads rate limited, all misses look identical. Needs `hardening.sql` section 9.
- **Model evaluation:** `npm run eval` (or `node scripts/eval-models.js --min-valid 0.9 --json report.json`) scores every configured model on JSON validity and latency over 12 prompts. Run it with real keys before trusting a fast model for structured stages.

## v6: proof layer (7 November 2026)
- **/proof.html** (backed by `metrics.js` and `hos_public_metrics`): live, database-counted usage, approvals, emails, shared links, a server-side re-hash of the latest 3,000 ledger entries, and 24 hour model health. Aggregate only, no personal data, rate limited, cached 60 s. It lists what is not proven. Needs `hardening.sql` section 10. The figures are real, so they will be small until real people use it; do not edit or pad them.
- **Deployment self-check** (`diagnose.js`): set `HOS_ADMIN_TOKEN` (16+ characters) in Netlify, then open `/.netlify/functions/diagnose` with header `x-admin-token`. It lists missing environment variables and missing database updates in plain words. Without the token it returns 404.

## v7 — what changed
- Understanding Engine v2 (understood / already known from your memory / unknown / questions / assumptions / tasks / next steps).
- Trust Kernel: one server verifier, scoped + expiring + single-use + revocable approvals (`_permissions.js`, `permissions.js`).
- Research workflow: SSRF-safe reader of pages you supply, quotes verified in code, SHA-256 page fingerprints (`research.js`, `_fetch.js`).
- Run report from server-written events (`report.js`, `_events.js`); memory conflict check (`memory-check.js`).
- Grouped navigation, hero, footer; Command Center live approvals/failures/industries.
- Pages: investors, security, architecture, team (`public/data/project.json` drives the team page).
- Security automation: `npm run check` (tests + SQL policy tests + `scripts/security-check.js`), `npm run audit`, CI workflow, SECURITY.md, security.txt.
- Database: run `supabase/hardening.sql` again (new section 11).
- Docs: `docs/QA_MATRIX.md`, `docs/DEMO_SCRIPT.md`. Browser test: `tests/e2e/v7.mjs` (needs Playwright installed).

## v8 — investor journey
- Security-response journey (`secops.js`, `_secops.js`, `public/secops.js`): simulated event -> AI understands and explains risk (you can correct it) -> recommends ONE action from a fixed allowed list (code-validated) -> you approve (approval text is bound to the action id) -> applied to a sandbox control plane -> server verifies six checks and fingerprints the evidence -> audit record (JSON download).
- Interactive architecture map on `architecture.html` (select parts, play a request).
- Database: run `supabase/hardening.sql` again (new section 12).
- The event and the target systems are SIMULATED. Real identity-provider, firewall and payment connectors are roadmap.


## Live verification, model quality, function audit
See `docs/LIVE_VERIFICATION.md` (`npm run live-check`, `npm run eval:quality`, `npm run audit:functions`) and `docs/SECURITY_REVIEW.md` (internal review, not independent).


## v9 interface
New light theme with automatic dark mode (`public/ui.css`), phone bottom navigation, simplified start screen, self-hosted Bricolage Grotesque and Figtree fonts. Background animation removed.

## Presentation mode (v9.4)
Open the app, choose More, then Presentation mode (or visit `/?present=1`). It runs the security demo full screen with a caption for each step. The alert is simulated and labelled; the AI analysis, approval, ledger entry, action record, checks and audit record are real. Press Escape to exit.

## Evidence pack and signature background (v9.5)
- **Evidence pack** (Trust Kernel, Evidence pack button): downloads one self-contained HTML file with the person's chained ledger entries and a verifier that re-computes every SHA-256 hash in the opener's own browser, with no account and no network. A built-in button shows what tampering looks like on an in-memory copy. It proves order and no edits inside the chain; it does not prove the action's outcome, and newer entries removed from the end are only caught by a saved receipt. Code: `public/evidence.js`, test: `tests/e2e/evidence.mjs`.
- **Signature background:** the supplied octopus image is used on every page (`public/ui.css`). Wide screens use the full image, portrait screens a crop centred on the octopus (`public/img/`). Both use cover sizing under a dark overlay (measured: about 99 percent of background pixels give at least 4.8 to 1 contrast for secondary text; `tests/e2e/bgcontrast.mjs`). Cards and tables stay solid. The untouched original is `source-assets/octopus-original.webp`.

## Build 9.8 (26 November 2026)
Added: research results in eight evidence groups (assumptions and contradictions are new), forecasts labelled hypothetical, case files with search, rename and guarded delete, team member removal and leaving, an accessibility fix on the invite role. New documents: `docs/TEST_REPORT.md`, `docs/FEATURE_STATUS.md`, `docs/ARCHITECTURE.md`, `docs/DEPLOYMENT_AND_RECOVERY.md`, `docs/ROADMAP.md`. Run `supabase/hardening.sql` again: it adds the case-name column.


## Setup
See docs/SETUP_ENVIRONMENT.md for every setting. Run supabase/hardening.sql after each update.
