# Feature status and known limitations (build 9.7)

| Feature | Status | Detail |
|---|---|---|
| Intention to eight-stage workflow | **Fully working** (tested against stand-ins) | Honest progress, retry, cancel, no fake steps |
| Command Center state line | Fully working | Waiting, understanding, planning, waiting for approval, executing, verifying, completed, failed, from real activity. "Gathering permitted information" only while pages are really being read |
| Model registry, routing, fallback, health | Fully working | Records each attempt; shows model, reason, fallback. Only one model answers each request; there is no multi-model animation |
| Trust Kernel permissions | Fully working | Server-enforced, scoped, expiring, single-use, revocable, history |
| Ledger, record verification, evidence pack | Fully working | Hash-chained, verifiable in the browser and offline. **Not** cryptographically signed |
| Evidence intelligence | Fully working | Eight groups; quotes verified by code on pages you supply |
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
