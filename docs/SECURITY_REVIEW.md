# Internal security review (v8)

**Status: internal, performed by the builder with fresh eyes. This is NOT an independent penetration test and must not be described as one.**

## Method
Read every server function and the browser code that renders server or model text; ran 16 automated gates (`npm run security`),
`npm audit --omit=dev` (0 known vulnerabilities in production dependencies), a browser test that injects script payloads into every
server and model string (`tests/e2e/xss.mjs`: nothing executes), and targeted tests of the web reader, approvals and security demo.

## Build 10.0 hardening pass (29 Nov 2026)

Found and fixed while building the scorecard:
- Inline style blocks on four pages forced the content policy to allow inline styles everywhere. They moved to files and the policy now blocks inline style blocks (inline style attributes remain allowed; scripts never are).
- Browsers on other websites could, in principle, be made to call the endpoints. Every endpoint now refuses a request whose Origin is not this site.
- Request keys that change how objects behave (`__proto__`, `constructor`, `prototype`) are now dropped before any handler sees a body.
- Browser database roles still held TRUNCATE, REFERENCES and TRIGGER on every table. They are now withdrawn, including for future tables.
- The public health probe could be used to hit the database on every call; the database check is now remembered for 15 seconds.
- Added Cross-Origin-Resource-Policy, X-Permitted-Cross-Domain-Policies and a tighter Permissions-Policy.
- Added automatic dependency updates and code scanning (run on GitHub once uploaded).
- Added `scripts/security-scorecard.js`: 86 checks across the OWASP Top 10, proven able to fail by 12 deliberate breakages (`tests/scorecard.test.js`), and a browser test that runs every page under the real production policy with zero violations.

See docs/SECURITY_SCORECARD.md for the current result. It is a self-assessment, not an independent audit.

## Found and fixed (earlier builds)
1. **Web reader address checks (SSRF).** IPv6 private-range detection was a deny-list and missed 6to4 (`2002:7f00:1::`), `::127.0.0.1`,
   `fec0::` and `::ffff:0:7f00:1`. Replaced with an allow-list: only global unicast addresses pass; unparseable counts as private.
2. **Trailing-dot host** (`https://localhost./`) passed URL validation (it was still stopped later by the DNS check). Now normalised first.
3. **Proof page false alarm.** Server integrity check hashed raw database timestamps; now normalised, with a test.

## Reviewed and found sound
Approval binding (owner, case, wording, age, revocation, single use enforced by database unique keys); ownership checks on every
case, event and share read; output escaping in share and proof pages; no secrets in repository; security headers; request size limits.

## Known limits
- Tested against in-memory stand-ins and a local database engine, not production, until you run `scripts/live-check.mjs`.
- The email scope accepts the main-flow approval by design.
- Anurag's earlier functions were not reviewed (files not supplied).
- No testing of Supabase, Netlify, Groq or Resend themselves, denial-of-service at scale, or social engineering.
- Nothing here claims the system is unhackable. No such claim can be made.

## Recommended
Outside penetration test; dependency and secret scanning in CI (already in `.github/workflows/ci.yml`); a published contact (`/.well-known/security.txt`).
