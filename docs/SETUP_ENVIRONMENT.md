# Setup: every setting, what it does, and what happens if it is missing

Set these in Netlify: Site configuration, Environment variables. After changing any, trigger a new deploy. Never put a secret in GitHub.

## Required (the app does not work without these)
| Name | What it is |
|---|---|
| `SUPABASE_URL`, `SUPABASE_ANON_KEY` (also in `public/config.js`), `SUPABASE_SERVICE_ROLE_KEY` | Your database. The service key is secret and only ever lives in Netlify |
| `GROQ_API_KEY` | The AI provider. Without it, nothing can answer |
| `HOS_IP_SALT` | A long random string. Network addresses are stored only as a hash made with it |

## Strongly recommended
| Name | What it does | If missing |
|---|---|---|
| `RESEND_API_KEY`, `MAIL_FROM` | Send approved emails | Email is switched off and says so |
| `HOS_ADMIN_TOKEN` | Opens the private metrics view | Metrics view stays closed |
| `HOS_SIGNING_KEY` | Signs ledger checkpoints so outsiders can check them. Make one with `node scripts/make-signing-key.js`. Keep the private line secret; share only the public line | Signed checkpoints say "not switched on" |

## Optional features
| Name | What it does | If missing |
|---|---|---|
| `HOS_CONNECTORS` | Company systems a person may send one approved, signed message to. JSON, up to 5, for example `{"slack_ops":{"label":"Ops channel","url":"https://hooks.example.com/...","secret":"at least 16 random characters"}}` | No destinations are offered |
| `HOS_MODEL_VISION` | Name of a model that accepts images. Switches on "Read an image" | The tool says "not switched on". No stand-in is used |
| `HOS_MODEL_CODE` | Name of a code model for "Review code or text" | A general deep model reviews it and the answer says so |
| `HOS_SPECIAL_BASE_URL`, `HOS_SPECIAL_API_KEY` | Run the two specialist models on your own or another vendor's OpenAI-style server instead of Groq | Groq is used |
| `HOS_PRICES` | Your prices so each answer can show an estimated cost. US dollars per million tokens, by model id: `{"gpt-oss-120b":{"in":0.15,"out":0.60},"gpt-oss-20b":{"in":0.075,"out":0.30}}` (these two figures were on Groq's public model page on 29 Nov 2026; confirm before relying on them) | Cost shows as "not estimated" |
| `HOS_COMPAT_BASE_URL`, `HOS_COMPAT_MODEL`, `HOS_COMPAT_API_KEY`, `HOS_COMPAT_TIER` | A self-hosted or other-vendor model for general work | Not used |
| `HOS_PREFER_LOCAL=1`, `HOS_MODEL_PRIORITY`, `HOS_BUDGET_MS` | Routing order and time budget | Defaults apply |
| `HOS_IP_DAILY_LIMIT`, `HOS_GLOBAL_EMAIL_CAP`, `HOS_METRICS_PER_IP`, `HOS_SHARE_VIEWS_PER_IP` | Abuse limits | Safe defaults apply |

## Auth settings in Supabase (not environment variables)
- Authentication, Multi-factor: turn on TOTP, so people can use an authenticator app.
- Authentication, Providers: keep Anonymous sign-ins on and Email on.
- Authentication, URL configuration: set the site URL to your live address.

## Database
Run the whole of `supabase/hardening.sql` in the SQL editor. The last result must show every row `ok = true`. It is safe to run again.

## What a model name must be
For `HOS_MODEL_VISION`, use the exact id your provider documents for a model that accepts images. As of 29 Nov 2026 Groq's public model list did not mark any model as accepting images, so check your provider's current list. This build has not been run against a real vision model.
