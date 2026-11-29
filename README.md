# Hybrid Octopus OS (prototype)
An AI planning agent that never acts without your recorded approval.

Run: `node server.js` then open http://localhost:3000 (Node 18+, no dependencies). Test: `node test.js`.
Optional live AI: `ANTHROPIC_API_KEY=... node server.js` (model via ANTHROPIC_MODEL). Without a key a local rule-based planner is used.

What works: intent to plan with risk level; approval gate (server refuses execution without it; high risk needs acknowledgement);
reading up to 3 https pages with SSRF protection, SHA-256 fingerprints and code-checked quotes; outcome capture; user-controlled memory;
hash-chained ledger with integrity verification; JSON export. Data lives in data/db.json.
Also: read-only 24-hour share links, erase-all, parallel page reads, redirect-safe fetching.
Not included: accounts/teams, real email sending, multi-language, PDF export, offline mode. Single local user, no auth: do not expose publicly.

## Setup for the extra features
- Team approvals: open the Team tab, create the owner, then create invite keys. With 2+ members, high-risk plans need two different approvers.
- Email: `RESEND_API_KEY=... MAIL_FROM="Name <you@yourdomain.com>" node server.js`. Without MAIL_FROM, Resend's test sender only delivers to your own address. Free plan: 100 emails/day (check resend.com/pricing).
- Languages: English, French, Spanish, Portuguese for the interface labels. Plans from the local planner are in English. With ANTHROPIC_API_KEY set, plans follow your goal's language.
- PDF: built in, Latin characters only. Offline: a service worker caches the app and your last-loaded cases; actions need the server.
