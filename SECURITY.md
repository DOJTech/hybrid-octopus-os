# Security
**Reporting:** email the address in your privacy page with details. Do not post secrets or open public issues for vulnerabilities.

## What is in place
Approval gate enforced by the server. Hash-chained ledger in a database that refuses edits. Roles with instant revocation. Cookie sessions (HttpOnly, SameSite=Strict, CSRF token). Optional two-step login (authenticator app). Rate limits and lockouts. Optional encryption at rest (AES-256-GCM). SSRF protection when reading web pages. Untrusted page and alert text never gets to instruct the AI. Strict content security policy with no inline scripts, `__Host-` cookies when on https, no-store caching of private data, extra browser headers. No outbound email, so no mail credentials to protect.

## Recently hardened
Web pages are fetched with the address checked at connection time (blocks private, loopback, link-local, IPv4-mapped IPv6 and DNS-rebinding tricks) and addresses with a username or password are refused. Oversized or malformed requests get a clear 4xx, never a crash (`node fuzz.js`). Two-step codes lock an account for 10 minutes after 5 wrong tries.

## Not done yet
With TRUST_PROXY=1 the first address in X-Forwarded-For is used for rate limits, which a client can fake; the per-account lockout covers the two-step code. 
No independent penetration test. No SOC 2 or similar audit. Single server, single database file. Access keys are long-lived (use two-step login for people).

## Rules for operators
Never commit .env. Set OCTO_DATA_KEY, OCTO_SETUP_CODE, COOKIE_SECURE=1. Rotate keys with rotate-key.js. Turn on two-step login for the owner. Keep backups off the server.
