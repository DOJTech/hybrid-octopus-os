# Deploying Hybrid Octopus OS

## Which platform for what
| Platform | Use it for | Real users? |
|---|---|---|
| **Render, paid web service + persistent disk** (render.yaml) | The app | Yes. Files on the disk survive restarts and deploys. One instance only. |
| **Render, free web service** | A demo you show people | No. Per Render's docs it sleeps after 15 idle minutes (about a minute to wake) and its filesystem, including SQLite, is wiped on every restart or redeploy. Free Postgres databases expire after 30 days. Download backups first. |
| **Netlify** (netlify.toml, folder site/) | The investor landing page only | The app cannot run there: it is a long-running Node server with a database file. Put the app's Render address in APP_URL inside site/index.html. |
| **Other hosts** (VPS, Fly.io volumes, Docker) | The app | Yes, if Node 22.13+ and a persistent disk. I have not checked their current free tiers. Use the Dockerfile. |

## Switch on live AI in 5 steps
1. Create a key at console.anthropic.com (add credit there).
2. Put it in ANTHROPIC_API_KEY (Render: Environment tab, or your local .env file), then restart.
3. Open the app, Team tab, create the owner. Then Proof tab, Run service checks: it makes one real call and shows the model, the time, or the exact error.
4. Plan something on the Command tab. The card should say "Planned by AI" with the models used.
5. If it says "failed" with an HTTP error, the message tells you why (401 bad key, 404 wrong model name, 429 limit, 400 no credit).

## Live AI for free (no credits)
The app works fully with no key at all (built-in planner, free). To add live AI for free, use any provider with a free tier through the OpenAI-compatible setting. Leave ANTHROPIC_API_KEY empty and set:
| Name | Value |
|---|---|
| OCTO_AI_PROVIDER | openai |
| OCTO_AI_API_KEY | the free key from the provider |
| OCTO_AI_BASE_URL | Groq: https://api.groq.com/openai/v1 · Gemini: https://generativelanguage.googleapis.com/v1beta/openai · OpenRouter: https://openrouter.ai/api/v1 · Ollama (your own computer): http://localhost:11434/v1 |
| OCTO_AI_MODEL | Groq: openai/gpt-oss-20b · Gemini: a current Flash model name from aistudio.google.com · OpenRouter: a model ending in :free · Ollama: llama3.2 |
Model names change often: Groq retired llama-3.1-8b-instant on 16 August 2026 and recommends openai/gpt-oss-20b (or openai/gpt-oss-120b). If a model name stops working, the Proof tab's Run service checks lists the names your key can use.
Get keys: console.groq.com/keys, aistudio.google.com/apikey, openrouter.ai/keys. As of the sources I found (2026), Groq, Google AI Studio and OpenRouter free tiers need no credit card, with limits of roughly 30 requests per minute on Groq's small model and 50 per day on OpenRouter's free models. Limits change often, so check each site. Free tiers can use your prompts to improve their models: do not put confidential data through them. Small free models write weaker plans than Claude: run `npm run eval` to measure.
Then restart and use Proof tab, Run service checks.
**Different models per job (proves routing):** on Groq set `OCTO_MODEL_REASONING` = `openai/gpt-oss-120b`, `OCTO_MODEL_LANGUAGE` = `openai/gpt-oss-20b`, `OCTO_MODEL_FALLBACK` = `openai/gpt-oss-20b`, keep `OCTO_AI_MODEL` = `openai/gpt-oss-20b`. Run service checks lists each model's result; the Proof tab turns "Model routing across different models" green when two or more have answered.

## Email without your own domain (Gmail address)
Gmail SMTP does not work on Render's free plan: Render blocks SMTP ports 25, 465 and 587 there (paid plans allow 465 and 587). Use an email service's web API instead:
1. **Brevo** (brevo.com, free account): in Brevo add your Gmail address as a sender and confirm it by email, then create an API key (SMTP & API, API keys). On Render set `BREVO_API_KEY` = that key and `MAIL_FROM` = `Octopus <yourname@gmail.com>`. Check Brevo's site for current free limits. Mail sent "from" a Gmail address through a service may land in spam, so test it first.
2. **Resend without a domain**: leave `MAIL_FROM` unset. It only delivers to the email you signed up to Resend with, which is fine for testing.
Then Proof tab, Run service checks.

## Deploy the app on Render
1. Push this folder to a GitHub repository (.env and data are git-ignored).
2. Render dashboard, New, Blueprint, pick the repository. Render reads render.yaml.
3. When asked, paste values for ANTHROPIC_API_KEY, RESEND_API_KEY and MAIL_FROM (the other values are already set).
4. After deploy, open the address, go to Team, create the owner, then Proof, Run service checks.
5. Copy OCTO_DATA_KEY from the service's Environment tab into a password manager. Lose it and the data cannot be read.
6. Put the Render address in site/index.html (APP_URL) and deploy the site/ folder on Netlify (New site, Import from Git, publish directory site).

## Environment variables
Place them in Render: service, Environment. Locally: a .env file next to server.js. Docker: `--env-file .env`. Never commit them.
| Name | Value | What it does |
|---|---|---|
| NODE_VERSION | 22 | Render only. The app needs Node 22.13 or newer. |
| PORT | leave unset on Render | Render sets it. Locally 3000. |
| DB_PATH | /var/data/octopus.sqlite | Database file. Must be on the persistent disk. |
| OCTO_DATA_KEY | 64 random hex characters | Encrypts stored data. Make one: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` |
| ANTHROPIC_API_KEY | sk-ant-... from console.anthropic.com | Live AI. Without it the local planner runs. |
| OCTO_MODEL_REASONING / _LANGUAGE / _CODING / _VISION | claude-sonnet-5-5 / claude-haiku-5-5 / claude-sonnet-5-5 / claude-sonnet-5-5 | Model per job. |
| OCTO_BACKUP_HOURS / OCTO_BACKUP_KEEP | 24 / 7 | Automatic backups into the data folder. Useless on Render's free plan (wiped on restart); use a paid disk and also copy backups elsewhere. |
| OCTO_ALERT_TOKEN | a long random secret | Turns on real alert intake. Make one like OCTO_DATA_KEY. Monitoring tools send it to prove they are allowed. |
| OCTO_SETUP_CODE | a secret word you choose | Required to create the owner. Stops strangers claiming an empty app. |
| OCTO_AI_DAILY_LIMIT | 500 | Most AI calls per day. Protects your bill. Past it, the local planner is used. |
| ANTHROPIC_BASE_URL | leave unset | Only for a proxy or testing. Default https://api.anthropic.com. |
| OCTO_MODEL_FALLBACK | claude-haiku-5-5 | Used if the first model fails. |
| RESEND_API_KEY | re_... from resend.com | Real email. |
| MAIL_FROM | Octopus <alerts@yourdomain.com> | Sender on a domain verified in Resend. |
| COOKIE_SECURE | 1 | Secure cookies and HSTS. Set when served over HTTPS. |
| TRUST_PROXY | 1 | Use the real visitor address behind Render's proxy for rate limits. |
| OCTO_RETENTION_DAYS | 90 | Auto-delete cases older than this. Leave unset to keep everything. |

## Real alerts from a monitoring tool
1. Set `OCTO_ALERT_TOKEN` in Render (a long random secret) and redeploy.
2. In your monitoring tool, add a **webhook** notification: method POST, address `https://YOUR-APP.onrender.com/api/alerts/intake`, JSON body. Send the token in a header `Authorization: Bearer YOUR_TOKEN` (best) or `X-Alert-Token`. If the tool cannot set headers, add `?token=YOUR_TOKEN` to the address (it can then appear in that tool's logs).
3. Body: `{"title":"API is down","message":"Health check returned HTTP 503 for 3 minutes.","severity":"critical","source":"my-monitor"}`. Common shapes from Uptime Kuma, UptimeRobot and Prometheus Alertmanager are also understood. I tested them with sample payloads, not with those live tools.
4. Each alert becomes a case marked REAL ALERT, at least medium risk, waiting for a human decision. Repeats of the same alert within an hour merge into one case. After approval, "Use this alert as the source" reads the real alert text and checks quotes against it.
5. Test without any tool: Proof tab, "Send a test alert" (marked TEST ALERT, never counted as real). The Proof label turns green only after a real alert arrives through the webhook.

## Make every Proof item green
| Proof item | What to do |
|---|---|
| Role-based access and revocation | Open the app, Team tab, create the owner. Save the key shown: it appears once. |
| Live AI reasoning and model routing, Other AI vendors | Set the AI variables, redeploy. The app tests the AI by itself at startup and the Proof tab shows the result or the exact error. Run service checks to re-test. |
| Real email sending | Set `BREVO_API_KEY` and `MAIL_FROM` (or Resend), redeploy, then Run service checks. |
| Security alert scenario | Set OCTO_ALERT_TOKEN and connect a monitoring tool (section above). It turns green after the first real alert arrives. The investor demo button stays simulated. |
Hosted mode (COOKIE_SECURE=1) refuses all use until the owner exists, so strangers cannot use your AI quota. Also set `OCTO_SETUP_CODE` to any secret word: only someone who knows it can create the owner. This matters most on Render's free plan, where a restart wipes the owner and the first visitor could claim it.

## Before real users
Download a backup weekly (Cases tab). Have the privacy page (public/privacy.html) reviewed by a lawyer. Run `npm test` and `npm run eval` after every change. Use the Copilot Space prompts for Postgres, single sign-on and more AI vendors.
