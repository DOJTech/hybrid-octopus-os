<div align="center">

# 🐙 Hybrid Octopus OS

### AI recommends. You decide.

An approval-gated AI decision platform with **verified evidence** and a **tamper-evident audit trail**.
Nothing happens without a recorded human decision, and every claim is checked against its source.

[![CI](https://github.com/DOJTech/hybrid-octopus-os/actions/workflows/ci.yml/badge.svg)](https://github.com/DOJTech/hybrid-octopus-os/actions)
![Node](https://img.shields.io/badge/node-%E2%89%A5%2022.13-3c873a)
![Dependencies](https://img.shields.io/badge/dependencies-0-brightgreen)
![Status](https://img.shields.io/badge/status-early%20MVP-blue)

</div>

---

## The idea in 30 seconds

Most AI agents try to take the human out of the loop. Hybrid Octopus OS makes the human decision the product.

> A monitoring tool reports *"API is down"* → the app turns it into a case → the AI explains **what it understood, what is missing, your options, their risks and what to verify** → **you approve** → the app reads the real alert and sources, **checks every quote against the original text**, and writes the whole story into a ledger nobody can quietly edit.

## How it works

```mermaid
flowchart LR
  A[1 Intention] --> B[2 Understanding] --> C[3 Orchestration] --> D[4 Decision support] --> E{{5 Human approval}} --> F[6 Action] --> G[7 Verification] --> H[8 Learning]
```

| Stage | What happens |
|---|---|
| Understanding | Restates your goal, finds missing information and constraints, recommends the next step |
| Orchestration | Sends each goal to the right model (code, complex or risky, simple), with fallback and a quality check that repairs weak plans |
| Decision support | Three options with consequences, risks, alternatives, and what to verify first |
| Human approval | Enforced by the server. High-risk plans need an explicit acknowledgement, and two different people once a team exists |
| Action and verification | Reads sources, checks each quote in code, fingerprints pages (SHA-256), scores the evidence, can re-check later |
| Learning | Records the real outcome; memory and recall show only what was stored, never invented text |

## What you get

| Capability | In plain words |
|---|---|
| **Approval gate** | The server refuses any action without a recorded approval |
| **Evidence you can trust** | Quotes are verified against the page; invented quotes are flagged UNVERIFIED |
| **Reality ledger** | Request, recommendation, approval, action and verification in order, hash-chained, in a database that refuses edits |
| **Real alerts in** | Secured webhook turns alerts from monitoring tools into cases waiting for approval; repeats are merged |
| **Smart model routing** | Different jobs go to different models, with automatic fallback |
| **Free to start** | Built-in planner needs no key. Free AI providers (Groq, Gemini, OpenRouter, Ollama) work too |
| **Teams and security** | Owner, approver and viewer roles, instant revocation, `__Host-` cookie sessions, CSRF checks, strict content security policy, two-step login, rate limits, encryption at rest, private-address blocking |
| **Every device** | Phone, tablet and desktop layouts; installable; offline reading and safe sync of goals and notes |
| **Languages** | English, French, Spanish, Portuguese; AI plans are written in your language |
| **Operations** | Full self-test button, automatic backups, key rotation, health checks, PDF export, share links |

## Proof, not promises

- **112** automated checks and a **368-request** attack run (malformed and hostile input): the server never crashes.
- A **13-check live self-test** (Proof tab) runs the key functions for real on *your* server and shows PASS or FAIL with the reason.
- **Investor Proof Mode** labels every capability *Actually working and verifiable*, *Demonstration only* or *Future development*, computed live from the running server. Nothing is marked working on a guess.
- A planner evaluation (`npm run eval`) scores plans on sample goals.
- **No inline scripts:** the page runs under a strict content security policy (`script-src 'self'`), and a test checks there are no inline event handlers.

## Quick start

```bash
node -v            # needs 22.13 or newer (nodejs.org, LTS)
node server.js     # no install, no keys needed
```

Open http://localhost:3000 and keep the terminal open. Run `node test.js` to check everything.

## Switch on the extras (all optional)

| Want | Set |
|---|---|
| Live AI, free | `OCTO_AI_PROVIDER=openai`, `OCTO_AI_API_KEY`, `OCTO_AI_BASE_URL`, `OCTO_AI_MODEL` (Groq, Gemini, OpenRouter, Ollama) |
| Live AI, paid | `ANTHROPIC_API_KEY` |
| Real alerts | `OCTO_ALERT_TOKEN`, then point a monitoring tool at `/api/alerts/intake` |
| Encryption and safe owner setup | `OCTO_DATA_KEY`, `OCTO_SETUP_CODE`, `COOKIE_SECURE=1`, `TRUST_PROXY=1` |

Every variable, its value and where to get it: **[DEPLOY.md](DEPLOY.md)**. Put them in a `.env` file locally (copy `.env.example`) or in your host's Environment tab. Never commit `.env`.

## Deploy

- **Render** runs the app. Use a paid plan with a disk for real users: the free plan sleeps and erases data on restart (fine for demos). `render.yaml` is included.
- **Netlify** hosts only the investor landing page in `site/`.
- **Docker** and a CI workflow are included. Serve over HTTPS and run one instance.

## Honest status

Early MVP. What is **not** done: no independent security audit; one server with a single SQLite file (Postgres is the next step); free hosts erase data; free AI models write weaker plans than Claude; translations are machine-written; no customers yet. Details in [SECURITY.md](SECURITY.md), the plan for next steps in [COPILOT_SPACE.md](COPILOT_SPACE.md), and operations in [RUNBOOK.md](RUNBOOK.md).

## Fits every screen
Checked in a real browser at 7 sizes (small phone, phone, phone sideways, tablet both ways, laptop, large desktop) across all six tabs: no sideways scrolling, no cut-off text, large tap targets on touch screens, and a bottom tab bar on phones. Re-run the check with `tools/layout-check.js`.

## If localhost shows an error

1. Check `node -v` is 22.13 or newer.
2. Run `node server.js` from the folder that contains it, and keep that window open.
3. If the port is busy: `PORT=3001 node server.js` (Windows: `set PORT=3001&& node server.js`).
4. Hard refresh with Ctrl+Shift+R.

## Project map

| File | Purpose |
|---|---|
| `server.js` | The whole server: API, approval gate, ledger, AI routing, alerts, security |
| `public/index.html` | The app (works on all screen sizes, installable) |
| `netguard.js` | Decides which web addresses are safe to read |
| `test.js`, `fuzz.js`, `evals/run.js` | Tests, attack run, planner evaluation |
| `rotate-key.js` | Re-encrypts data with a new key |
| `site/` | Static investor landing page (Netlify) |
| `DEPLOY.md`, `SECURITY.md`, `RUNBOOK.md` | Setup, security, operations |

---

<div align="center">

**Founder:** Anurag Yadav · **Partner and Builder:** Dolapo Oyatomi

</div>
