# Security
**Reporting:** email the address in your privacy page with details. Do not post secrets or open public issues for vulnerabilities.

## What is in place
Approval gate enforced by the server. Hash-chained ledger in a database that refuses edits. Roles with instant revocation. Cookie sessions (HttpOnly, SameSite=Strict, CSRF token). Optional two-step login (authenticator app). Rate limits and lockouts. Optional encryption at rest (AES-256-GCM). SSRF protection when reading web pages. Untrusted page and alert text never gets to instruct the AI. Security headers, no secrets in logs.

## Not done yet
No independent penetration test. No SOC 2 or similar audit. Single server, single database file. Inline scripts are still allowed by the content security policy. Access keys are long-lived (use two-step login for people).

## Rules for operators
Never commit .env. Set OCTO_DATA_KEY, OCTO_SETUP_CODE, COOKIE_SECURE=1. Rotate keys with rotate-key.js. Turn on two-step login for the owner. Keep backups off the server.
