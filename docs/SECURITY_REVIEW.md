# Internal security review (v8)

**Status: internal, performed by the builder with fresh eyes. This is NOT an independent penetration test and must not be described as one.**

## Method
Read every server function and the browser code that renders server or model text; ran 16 automated gates (`npm run security`),
`npm audit --omit=dev` (0 known vulnerabilities in production dependencies), a browser test that injects script payloads into every
server and model string (`tests/e2e/xss.mjs`: nothing executes), and targeted tests of the web reader, approvals and security demo.

## Found and fixed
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
