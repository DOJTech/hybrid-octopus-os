# Hybrid Octopus OS, Trust Kernel edition, deployment guide

This is the real, deployable version: a live reasoning call for every
intention, a real Postgres database, a real cryptographically hash chained
audit log, and the Trust Kernel governance layer, an Assumption Registry, a
multidimensional Uncertainty Budget, a Research Worthiness check, a real
self-critique pass, and six distinct human control actions, wired to real
backend behavior, not labels.

Identity is now genuinely verified: signing in sends a real code to the
email address someone types, through Didit, and nothing is trusted until
that comes back approved. That closes the gap the previous version of
this project was honest about, that anyone could type any email.

## What's real, and what is honestly not

Read this before you show it to anyone. It is the difference between a
demo that holds up under questions and one that doesn't.

**Real, and checkable:**
- Every Understanding, Recommendation, Consequence Preview, and set of
  Action Steps comes from a live call to Claude for that specific
  intention, not a template. Ask it something odd and it reasons about
  that odd thing.
- The Assumption Registry, Uncertainty Budget, Research Worthiness
  verdict, and Dissent pass are real structured output from that same
  call, stored and displayed as given, not decorated after the fact.
- The Risk Tier shown on the Recommendation screen is computed in code
  from three independent signals, reversibility, impact, and the worst
  uncertainty dimension, not read directly from one model generated
  field. See `computeRiskTier` in `netlify/functions/orchestrate.js`.
- Approve, Reject, Modify, Request Evidence, Escalate, and Pause are six
  distinct code paths in `netlify/functions/resolve.js`, not one status
  flag with different labels. Request Evidence makes a genuine second
  model call and appends what it actually finds.
- The audit log is a real cryptographic hash chain, enforced by a
  Postgres trigger, not application code, see `audit_events_hash_chain()`
  in `supabase/schema.sql`. The "Verify audit trail integrity" button
  calls `verify_audit_chain()`, which recomputes every hash from scratch
  and tells you plainly if anything doesn't match.
- Human Continuity and Memory are real rows in `intention_runs`, queried
  per signed in email, not session state that vanishes on refresh.
- The Reality-Based Learning Loop is real: when you report what actually
  happened, that real text is sent to the model along with the original
  prediction and confidence, and it assesses whether the original
  prediction was well calibrated, overconfident, or underconfident.

**Not real, stated plainly rather than faked:**
- **This is one model, not independent models.** The "Dissent" pass is a
  genuine self-critique step, the same model arguing against its own
  answer, which surfaces real tension worth seeing. It is not what the
  Trust Kernel master prompt calls a Model Independence Check, that
  requires a second, genuinely separate model provider. Wiring one in is
  possible, it is not wired in here, and nothing in this build claims it
  is.
- **There is no calibration score yet**, because calibration is a claim
  about accuracy over many real outcomes over real time. This build
  captures every prediction and every reported outcome, `outcome.calibration`
  on each run, so that score becomes real the first time there's enough
  history to compute it honestly. It is not there on day one, and
  nothing here pretends otherwise.
- **Security hardening is a slice, not the whole thing.** The reasoning
  prompt explicitly tells the model to treat the intention text as data,
  not instructions, and every URL and structured field from a model
  response is validated before it's stored or shown. Full adversarial
  resilience, red teaming, rate limiting, abuse detection, is a security
  engineering program, not a prototype feature, and isn't claimed here.

## 1. Create the database

1. Create a Supabase project.
2. Open the SQL Editor, paste in all of `supabase/schema.sql`, run it.
   This creates `permissions`, `decisions`, `audit_events` (now with a
   real hash chain trigger and a verification function), and
   `intention_runs`, the full Decision Object table.
3. From Project Settings, then API, copy the Project URL and the
   service_role key, both are server side secrets for Netlify's
   environment variables in step 3 below, never the frontend.

## 2. Get an Anthropic API key

console.anthropic.com, create a key. This powers every real reasoning
call in the app: orchestration, deeper evidence on request, and learning.

## 2b. Set up real email verification (Didit)

This replaces the old "just type an email" identity with a genuine check
that the person typing it actually owns it, a code sent to that inbox,
confirmed before anything is trusted.

1. Sign up at didit.me, open the Business Console.
2. Create an Application (a workspace for this project).
3. Go to Workflows, create a new simple workflow with the Email
   Verification feature enabled, publish it, copy its Workflow ID.
4. Go to Verifications, then Settings (the gear icon), copy your API Key.
5. Go to the webhook configuration for this Application, set the webhook
   URL to `https://your-site.netlify.app/.netlify/functions/didit-webhook`
   (your real Netlify URL once you have it from step 4 below), copy the
   `secret_shared_key` it gives you.

You'll add all three, the API key, the workflow ID, and the webhook
secret, as environment variables in the next step.

## 3. Deploy to Netlify

1. Push this project to GitHub, or use Netlify's upload flow.
2. Add new site, import the repository, `netlify.toml` handles the rest.
3. Environment variables, add:
   - `SUPABASE_URL`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `ANTHROPIC_API_KEY`
   - `SITE_URL`, required now, not just for notifications, Didit needs a
     real URL to send the browser back to after verification, for
     example `https://your-site.netlify.app`
   - `DIDIT_API_KEY`, from step 2b
   - `DIDIT_WORKFLOW_ID`, from step 2b
   - `DIDIT_WEBHOOK_SECRET`, the `secret_shared_key` from step 2b
   - `APPROVAL_WEBHOOK_URL`, optional, a Slack or Discord incoming
     webhook, escalating a decision posts there if this is set
4. Deploy, or redeploy if it ran before the variables were added.
5. Once you have your real Netlify URL, go back to Didit's webhook
   settings from step 2b and confirm the webhook URL matches it exactly.

Nothing needs configuring in `public/index.html`, it only talks to this
site's own Netlify Functions.

## How to test it like a real visitor would

1. Enter an email, one field, you're in immediately.
2. Type a real intention, something specific to you, not the examples.
   Watch Understanding, then Orchestration, then Recommendation build for
   real, if you type something unusual the recommendation will notice.
3. On the Recommendation screen, actually read the Assumption Registry
   and Uncertainty Budget, they'll differ meaningfully between a
   well-evidenced goal and a vague one.
4. At Approval, try Request Evidence before deciding, watch the evidence
   list genuinely grow with a new search.
5. Approve something, watch it execute, then tell it what actually
   happened in your own words at the Outcome screen, not the suggested
   placeholder, then read what it proposes to learn from that, and check
   whether it correctly says your original confidence was well
   calibrated, overconfident, or underconfident.
6. Open the Continuity drawer, click "Verify audit trail integrity."
   It should say the chain is intact. If you want to see it correctly
   catch a problem, that only happens if a row were altered directly in
   the database, not something this UI can trigger, that's the point.

## Troubleshooting

Netlify's function logs, Functions tab, then the function name, then
Logs, show the real error.

- **A run fails immediately with "Reasoning model unavailable."** Missing
  or invalid `ANTHROPIC_API_KEY`, check the exact status in the logs.
- **Everything fails with a 500 about SUPABASE_URL or
  SUPABASE_SERVICE_ROLE_KEY.** Missing or misspelled environment
  variable, redeploy after fixing it.
- **"Verify audit trail integrity" fails to run at all**, rather than
  returning pass or fail. This usually means `schema.sql` wasn't run in
  full, `verify_audit_chain()` is a Postgres function, confirm it exists
  under Database, then Functions, in the Supabase dashboard.
- **Request Evidence or a longer intention occasionally times out.**
  Netlify's synchronous function limit is 10 seconds on free and starter
  plans. The single orchestrate call budgets 8.5 seconds internally and
  the rest for the database write, it's tight by design to stay under
  the limit, but a very slow network hop can still occasionally lose the
  race. It fails cleanly with a message, just try again.
- **Clicking Enter says "Could not start verification."** Almost always
  `DIDIT_API_KEY` or `DIDIT_WORKFLOW_ID` missing or wrong, check the
  function logs for the exact status Didit returned.
- **The Didit flow finishes, but the page says verification "hasn't come
  back confirmed yet."** First check `SITE_URL` is your exact real
  Netlify URL, if it's wrong the browser never lands back in the right
  place. Then check the webhook URL configured in Didit's console matches
  `<your-site>/.netlify/functions/didit-webhook` exactly, and that
  `DIDIT_WEBHOOK_SECRET` matches the `secret_shared_key` Didit shows you,
  not a value you made up.
- **The webhook function logs "Rejected webhook: signature mismatch."**
  The webhook secret in Netlify's environment variables doesn't match
  the one in Didit's console, they have to be the exact same value, copy
  it again from Didit rather than retyping it.

## Rough monthly cost at low volume

Supabase and Netlify's free tiers comfortably cover early testing. The
only real ongoing cost is Anthropic API usage, billed per call, a few
cents per intention run through the full Trust Kernel pipeline.
