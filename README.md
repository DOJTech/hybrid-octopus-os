# Hybrid Octopus OS — real backend, real database, real auth

This is a genuine full-stack version of the prototype: every stage
(Understanding, Recommendation, Consequence, Execution planning, Outcome,
Learning) calls a live reasoning API (Groq, running the open-weight
gpt-oss-120b model) through your own serverless
functions — nothing is templated or hardcoded per-domain anymore. Auth,
the permission ledger, and stored memories are backed by a real Postgres
database with row-level security, so two different users signed in on two
different devices genuinely cannot see each other's data.

## What this is NOT

Being honest about scope, because a prototype pitched as more than it is
will fail the first serious test:

- **It does not perform real external actions.** The Execution stage
  generates a real, live, specific plan of steps for your intention — but
  clicking through those steps in the UI does not send an email, move
  money, or call a bank's API. Wiring a specific step to a real external
  system (e.g. actually sending an email via an email API) is further
  integration work, scoped per-step.
- **It has no tamper-proof audit trail.** The permission ledger is a real,
  persisted, per-user Postgres table — but it isn't cryptographically
  chained or hash-verified. Someone with direct database access could
  edit it. Real audit-grade proof for a bank would need that hardening.
- **It costs real money to run.** Every stage transition makes a live call
  to the Groq API using your own API key. This is no longer free —
  budget accordingly, and consider rate-limiting per user before opening
  this to the public.

## Stack

- **Frontend:** static HTML/JS (`public/index.html`) — no build step.
- **Backend:** Netlify Functions (`netlify/functions/*.js`), one per stage.
- **Database + Auth:** Supabase (free tier is enough to start) — Postgres
  with Row Level Security, and built-in email magic-link auth.
- **Reasoning:** Groq API (gpt-oss-120b), called server-side only (your
  key never reaches the browser).

## Setup (about 15–20 minutes)

1. **Create a Supabase project** at supabase.com (free tier).
   - In the SQL Editor, paste and run everything in `supabase/schema.sql`.
   - In Project Settings → API, copy your **Project URL** and **anon public
     key**.
   - In Authentication → Providers, email auth is on by default — magic
     links will work out of the box. For production, customize the email
     template and add your real domain under Authentication → URL
     Configuration.

2. **Get a Groq API key** at console.groq.com (free to start).

3. **Edit `public/index.html`** — near the top of the `<script>` block,
   replace:
   ```js
   const SUPABASE_URL = 'https://YOUR-PROJECT.supabase.co';
   const SUPABASE_ANON_KEY = 'YOUR-ANON-KEY';
   ```
   with your real values from step 1. (The anon key is safe to expose in
   the browser — Row Level Security is what actually protects the data.)

4. **Deploy to Netlify:**
   - Push this folder to a GitHub repo, or run `npx netlify deploy` from
     inside it.
   - In Netlify's site settings → Environment variables, add:
     - `SUPABASE_URL` — same project URL as above
     - `SUPABASE_SERVICE_ROLE_KEY` — from Supabase Project Settings → API
       (the **service role** key, not the anon key — this one is secret,
       never put it in `index.html` or any frontend code)
     - `GROQ_API_KEY` — your key from step 2
   - Deploy. Netlify auto-detects `netlify.toml` and builds the functions.

5. **Test it for real:** open the deployed URL, sign in with a real email,
   run an intention through all 8 stages, then reload the page — the
   permission ledger and remembered learnings should still be there,
   because they're in Postgres, not browser storage.

## Before opening this to real testers

Three things were added to make this safe and honest to hand to strangers:

1. **Daily rate limit.** Every function now caps each user at 40 reasoning
   calls/day (`DAILY_LIMIT` in `_common.js`) so a bored tester can't run up
   your API bill. Run `supabase/rate_limit.sql` once in the Supabase SQL
   editor, it adds the `api_usage` table this depends on.
2. **Feedback link.** A "Send feedback" mailto link now appears on the
   sign-in screen and in the persistent status bar. **Replace
   `YOUR-EMAIL@EXAMPLE.com` in `public/index.html`** (search for it, two
   occurrences) with the real address you want feedback sent to, or swap
   it for a Google Form link instead.
3. **Privacy line.** A one-line note now sits under the sign-in form:
   "Your data is private to your account, stored securely, and never
   sold." Keep this true, don't add analytics or third-party trackers
   without updating it.

## Four real feature additions

1. **Memory that actually shapes decisions.** `recommend.js` now pulls a
   user's last 6 `memory_items` and includes them in the prompt, and the
   model reports back which lesson, if any, it genuinely applied. This
   shows up in the UI under the recommendation's alternatives as "Informed
   by something learned from you before." This was the single item flagged
   as the next real capability jump; it is no longer just stored and
   displayed, it is used.
2. **Tamper evident, hash chained permission ledger.** A new function,
   `ledger.js`, is now the only thing that writes to `permission_ledger`.
   Each entry's hash is sha256 of this row plus the previous row's hash,
   computed server side. Run `supabase/ledger_hash.sql` once, it adds the
   `hash`/`prev_hash` columns and removes the old policy that let the
   browser insert rows directly, since a client writable row is not
   actually tamper evident. A "Verify integrity" button in the Trust
   Kernel modal recomputes every hash client side and reports the first
   broken link, if any, so this is checkable, not just claimed.
3. **Visibly live reasoning.** True token by token streaming from Groq
   would need Netlify's streaming function runtime, which is a different,
   riskier setup this project has not been tested against, so it was left
   out rather than shipped untested. Instead, the Orchestration screen now
   shows real status phases tied to the actual pending request, and the
   returned recommendation headline types itself out rather than appearing
   instantly. If real token streaming is wanted, properly built and
   tested, that is a good next request.
4. **Risk based approval gating.** `consequence.js` now also returns a
   `riskLevel` (low, medium, high) and flags `requiresExtraConfirm` for
   high risk actions, meaning genuinely hard to reverse, involving money,
   outbound communication, or someone else's data. When flagged, the
   Approval screen shows an extra checkbox that must be ticked before the
   Approve button is even clickable, both in the UI and as a second
   programmatic guard.

Run both new SQL files once, in any order, alongside the ones from before:
`supabase/rate_limit.sql` and `supabase/ledger_hash.sql`.

## Extending it

- To make a step of Execution actually perform an action, add the
  integration call inside `netlify/functions/execute.js` (or a new
  function it triggers), and have the frontend await that result per step
  instead of just animating a delay.

## The next four features

These are substantial, so here is what each actually does and what it does not:

1. **Real external action: sending an actual email.** When `understand.js`
   classifies an intention as genuinely being about sending an email, the
   Execution screen shows a real panel (recipient, subject, body) and a
   "Send real email" button, wired to the new `send-email.js` function,
   which calls Resend. Set `RESEND_API_KEY` in Netlify. Honest limit: on
   Resend's free tier without a verified sending domain, you can only send
   to your own account's email, not to arbitrary recipients, until you
   verify a domain at resend.com/domains. Everything else (other kinds of
   intentions) still gets the simulated step walkthrough as before, since
   only email is wired to a real integration so far.
2. **Multi-language reasoning.** A language selector (top right of the
   nav) now passes your chosen language into every reasoning call, so the
   understanding, recommendation, consequence, execution plan, outcome,
   and learning all come back written in that language. Scope note: this
   changes what the AI writes, not the app's own interface labels (buttons,
   headings) — those are still English. Full interface translation is a
   separate, much larger job if you want it next.
3. **Compliance audit export.** The Trust Kernel modal now has "Export
   CSV" and "Export PDF report" buttons. The PDF includes the integrity
   verification result at the top (genuinely recomputed, not just
   asserted) and every ledger entry below it, suitable for handing to
   someone doing a real compliance review.
4. **Team mode.** Run `supabase/team_mode.sql` once. A user can create a
   team from the new "Team" button, invite teammates by email as
   "approver" or "member," and check "run my next intention as this team"
   before starting one. An approver on that team can then see and approve
   that intention too, not just its original creator, enforced both by new
   Postgres row level security policies and a second check inside
   `ledger.js` itself. **Flagging this honestly:** this is new, real,
   multi account authorization logic that has not been exercised against
   real concurrent multi account traffic. Before trusting it with other
   people's real data, test it yourself with two separate real accounts
   and confirm account B cannot see account A's personal, non team
   intentions, and can only see and approve team scoped ones after being
   invited.

Run all four new SQL files once, in any order:
`supabase/rate_limit.sql`, `supabase/ledger_hash.sql`,
`supabase/team_mode.sql` (schema.sql should already be run from setup).
