# Feature status and known limitations (build 10.0)

| Feature | Status | Detail |
|---|---|---|
| Intention to eight-stage workflow | **Fully working** (tested against stand-ins) | Honest progress, retry, cancel, no fake steps |
| Command Center state line | Fully working | Waiting, understanding, planning, waiting for approval, executing, verifying, completed, failed, from real activity. "Gathering permitted information" only while pages are really being read |
| Model registry, routing, fallback, health | Fully working | Records each attempt; shows model, reason, fallback. Only one model answers each request; there is no multi-model animation |
| Trust Kernel permissions | Fully working | Server-enforced, scoped, expiring, single-use, revocable, history |
| Ledger, record verification, evidence pack | Fully working | Hash-chained, verifiable in the browser and offline. **Not** cryptographically signed |
| Evidence intelligence | Fully working | Eight groups; quotes verified by code on pages you supply |
| Private vault (end-to-end encrypted notes) | Fully working (tested on stand-ins) | Encrypted in the browser with a passphrase key; the database holds ciphertext only. Lost passphrase cannot be recovered. Offline guessing is possible for someone who copies the database, so a long passphrase matters |
| Specialist tools (image reading, code review) | Built, switched on by the operator | Needs HOS_MODEL_VISION (and optionally HOS_MODEL_CODE). Never run against a real vision model yet. Answers are marked not verified |
| Two-factor sign-in, two-person rule, signed checkpoints, company-system messages, portable memory, cost per answer | Built (see SETUP_ENVIRONMENT.md for what each needs) | Tested on stand-ins. Signing needs HOS_SIGNING_KEY, messages need HOS_CONNECTORS, cost needs HOS_PRICES |
| Investor Proof Mode | Fully working | 19 items under three labels: working, demonstration, future. Each has a check-it line |
| Privacy and Security Center | Fully working | Seven controls, reads your own account, states limits. Encryption at rest is the provider's; end-to-end encryption and two-factor are not built |
| Output evaluation | Fully working | Completeness score and token counts per answer, computed by code. Does not prove truth. Money cost not estimated |
| Octopus hub and stage transitions | Fully working | Lit by real stage progress; reduced-motion respected |
| Consequence preview and option comparison | Fully working | Labelled as AI forecasts; nothing promised |
| Memory engine (scope, correction, history, conflicts, search, disable, export) | Fully working | Dedicated demonstration included. Same account only |
| Expense intelligence demonstration | Fully working on fictional data | Totals computed by code; AI reasons that cite non-existent findings are dropped |
| Case files | Fully working | Search, rename, guarded delete, export |
| Team | Partially working | Invites, roles, removal, leaving work. Shared and private workspaces are role-based on cases; treat as **experimental** until tested with real separate accounts |
| Security event journey | **Simulated (labelled)** | Event is simulated. Analysis, approval, ledger, sandbox control, checks, audit are real |
| Action on a real company system | **Under development** | Not built. Only a sandbox record changes |
| Cross-tool or cross-app memory | **Future roadmap** | Not built |
| Cryptographic signing, independent witness | Future roadmap | |
| Real-device and other-browser support | Partially verified | Chromium only here; CI covers Firefox and WebKit |
| Production verification with real keys | **Not done** | Needs your keys: `scripts/live-check.mjs` |
| Independent security test | **Not done** | |
| Anurag's older function files | **Unaudited** | Not supplied |
| 2 to 3 minute investor demo video | **Not produced** | Cannot be recorded honestly from stand-ins. Record it on the live site with `docs/DEMO_SCRIPT.md` |

## Known limitations
- All tests ran against stand-ins. Treat live behaviour as unconfirmed until `docs/LIVE_VERIFICATION.md` is done.
- Model answer quality and speed depend on the real providers and the free tier limits.
- Memory matching is word based, so it can miss meaning.
- Email is "accepted by the provider"; reaching the inbox is not verified.
- Research reads only up to 3 https pages you supply, 400 KB each.
